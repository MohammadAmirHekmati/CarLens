import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  Animated,
  TextInput,
  ActivityIndicator,
  useWindowDimensions,
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  Camera,
  useCameraFormat,
  VisionCameraProxy,
  runAtTargetFps,
  runAsync,
  useCameraDevice,
  useCameraPermission,
  useFrameProcessor,
} from "react-native-vision-camera";
import { Worklets } from "react-native-worklets-core";
import { WebView } from "react-native-webview";
import {
  Flashlight,
  FlashlightOff,
  MapPin,
  ScanLine,
  Pause,
  Play,
  X,
  ArrowUpLeft,
  PencilLine,
  RotateCcw,
  Camera as CameraIcon,
  ChevronLeft,
  ChartNoAxesColumn,
  Trash2,
} from "lucide-react-native";
import Svg, { Defs, LinearGradient, Stop, Rect } from "react-native-svg";
import AsyncStorage from "@react-native-async-storage/async-storage";

const labels: string[] = require("./labels.json");
type Correction = { key: string; vector: number[] };
const storageKey = "sivd-v2-corrections";

function localMatch(vector: number[], examples: Correction[]) {
  let best = 0.96;
  let key = "";
  for (const example of examples) {
    const similarity =
      vector.reduce((sum, value, i) => sum + value * example.vector[i], 0) /
      1e8;
    if (similarity > best) {
      best = similarity;
      key = example.key;
    }
  }
  return key;
}

const cars: Record<string, string> = require("./cars.json");
const { prices, urlFor, importPage } = require("./pricing");
const readCards = `
  (() => {
    const cards = Array.from(document.querySelectorAll('article')).slice(0, 40);
    window.ReactNativeWebView.postMessage(cards.map(card => card.outerHTML).join(''));
  })();
  true;
`;
const plugin = VisionCameraProxy.initFrameProcessorPlugin("matchCar", {});
type Quote = {
  url: string;
  min: number;
  max: number;
  median: number;
  time: number;
  items: { title: string; price: number; link: string }[];
};
const money = (price: number) => price.toLocaleString("fa-IR");

const mint = "#70F3C1";
const regular = "Vazirmatn-Regular",
  bold = "Vazirmatn-Bold";
function normalize(text: string) {
  return text
    .toLowerCase()
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) & 15))
    .replace(/[\s‌-]/g, "");
}
function Finder({ scanning }: { scanning: boolean }) {
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!scanning) return;
    const movement = Animated.loop(
      Animated.sequence(
        [1, 0].map((toValue) =>
          Animated.timing(progress, {
            toValue,
            duration: 1900,
            useNativeDriver: true,
          })
        )
      )
    );
    movement.start();
    return () => movement.stop();
  }, [progress, scanning]);
  return (
    <View style={s.finder} pointerEvents="none">
      {[0, 1, 2, 3].map((i) => (
        <View
          key={i}
          style={[
            s.corner,
            i < 2 ? { top: 0 } : { bottom: 0 },
            i === 0 || i === 3 ? { left: 0 } : { right: 0 },
            { transform: [{ rotate: i * 90 + "deg" }] },
          ]}
        />
      ))}
      {scanning && (
        <Animated.View
          style={[
            s.beam,
            {
              transform: [
                {
                  translateY: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-66, 66],
                  }),
                },
              ],
            },
          ]}
        >
          <Svg height="3" width="100%">
            <Defs>
              <LinearGradient id="line" x1="0%" x2="100%" y1="0%" y2="0%">
                <Stop offset="0" stopColor={mint} stopOpacity="0" />
                <Stop offset=".5" stopColor={mint} />
                <Stop offset="1" stopColor={mint} stopOpacity="0" />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="2" fill="url(#line)" />
          </Svg>
        </Animated.View>
      )}
    </View>
  );
}
export default function App() {
  const { height } = useWindowDimensions();
  const [paused, setPaused] = useState(false);
  const [torch, setTorch] = useState(false);
  const [details, setDetails] = useState(false);
  const [typed, setTyped] = useState("");
  const frozen = useRef(false);
  const device = useCameraDevice("back");
  const format = useCameraFormat(device, [
    { videoResolution: { width: 1280, height: 720 } },
  ]);
  const examples = useRef<Correction[]>([]);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(storageKey)
      .then((raw) => {
        if (raw) examples.current = JSON.parse(raw);
        setSaved(examples.current.length > 0);
      })
      .catch(() => Alert.alert("اصلاحات قبلی خوانده نشد"));
  }, []);
  const { hasPermission, requestPermission } = useCameraPermission();
  const [active, setActive] = useState(true);
  const [manual, setManual] = useState("");
  const [match, setMatch] = useState("");
  const [result, setQuote] = useState<Quote>();
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [page, setPage] = useState("");
  const [pageError, setPageError] = useState("");
  const browser = useRef<WebView>(null);
  const streak = useRef({ key: "", count: 0 });
  const [detected, score, features] = match.split(":");
  const key = manual || (cars[detected] ? detected : "");
  const quote = result?.url === (key ? urlFor(key) : "") ? result : undefined;
  const locked = paused || editing || details || !!page || !!manual || !active;
  frozen.current = locked;
  function submitCorrection() {
    const word = normalize(typed);
    const id = Object.keys(cars).find((k) => normalize(cars[k]) === word);
    const partial = Object.keys(cars).filter((k) =>
      normalize(cars[k]).includes(word)
    );
    if (id) correct(id);
    else if (word.length >= 2 && partial.length === 1) correct(partial[0]);
    else
      Alert.alert(
        "نام خودرو مشخص نیست",
        "نام کامل مدل را با شماره یا تیپ آن وارد کن."
      );
  }
  function select(id: string) {
    setPaused(false);
    setManual(id);
    setMatch("");
    setEditing(false);
    streak.current = { key: "", count: 0 };
  }
  async function saveExamples(next: Correction[]) {
    try {
      await AsyncStorage.setItem(storageKey, JSON.stringify(next));
      examples.current = next;
      setSaved(next.length > 0);
    } catch {
      Alert.alert("ذخیره تغییرات انجام نشد");
    }
  }
  function correct(id: string) {
    Alert.alert(
      cars[id],
      "بردار ویژگی این خودرو برای تشخیص‌های مشابه فقط روی این گوشی ذخیره شود؟",
      [
        { text: "لغو", style: "cancel" },
        { text: "فقط انتخاب", onPress: () => select(id) },
        {
          text: "ذخیره و انتخاب",
          onPress: () => {
            const next = { key: id, vector: features.split(",").map(Number) };
            void saveExamples([next, ...examples.current].slice(0, 40));
            select(id);
          },
        },
      ]
    );
  }
  const report = useMemo(
    () =>
      Worklets.createRunOnJS((result: string) => {
        if (frozen.current) return;
        const [index, confidence, raw] = result.split(":");
        const local = raw
          ? localMatch(raw.split(",").map(Number), examples.current)
          : "";
        const name = local || labels[Number.parseInt(index, 10)] || "";
        const last = streak.current;
        streak.current = {
          key: name,
          count: last.key === name ? last.count + 1 : 1,
        };
        if (last.key !== name && name) setMatch("");
        if (streak.current.count >= 3)
          setMatch(
            name ? [name, local ? "local" : confidence, raw].join(":") : ""
          );
      }),
    []
  );
  const processor = useFrameProcessor(
    (frame) => {
      "worklet";
      runAtTargetFps(2, () => {
        "worklet";
        runAsync(frame, () => {
          "worklet";
          if (plugin) report(plugin.call(frame) as string);
        });
      });
    },
    [report]
  );

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) =>
      setActive(state === "active")
    );
    return () => sub.remove();
  }, []);
  useEffect(() => {
    let current = true;
    let timer: ReturnType<typeof setTimeout>;
    setQuote(undefined);
    setError("");
    if (key && active)
      prices(key)
        .then((data: Quote) => {
          if (!current) return;
          setQuote(data);
          timer = setTimeout(
            () => setRefresh((n) => n + 1),
            Math.max(1000, data.time + 300000 - Date.now())
          );
        })
        .catch(() => {
          if (current) setError("قیمت فعلاً در دسترس نیست");
        });
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [key, refresh, active]);

  const ready = !!device && hasPermission;
  const title =
    cars[key] ||
    (detected
      ? "پراید • تیپ نامشخص"
      : paused
      ? "اسکن متوقف شد"
      : "در جست‌وجوی خودرو");
  const field = () => {
    setTyped("");
    setEditing(true);
  };
  const resume = () => select("");
  return (
    <View style={s.root}>
      <StatusBar backgroundColor="#081214" barStyle="light-content" />
      <Modal
        visible={editing}
        transparent
        animationType="fade"
        onRequestClose={() => setEditing(false)}
      >
        <View style={s.shade}>
          <View style={s.sheet}>
            <View style={s.between}>
              <Pressable
                accessibilityLabel="بستن"
                style={s.icon}
                onPress={() => setEditing(false)}
              >
                <X color="white" />
              </Pressable>
              <Text style={s.title}>اصلاح تشخیص</Text>
            </View>
            <TextInput
              autoFocus
              style={s.input}
              value={typed}
              onChangeText={setTyped}
              placeholder="نام و مدل دقیق خودرو"
              placeholderTextColor="#94A4A6"
              onSubmitEditing={submitCorrection}
            />
            <Pressable style={s.primary} onPress={submitCorrection}>
              <Text style={s.action}>تأیید مدل</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      <Modal
        visible={details}
        transparent
        animationType="slide"
        onRequestClose={() => setDetails(false)}
      >
        <View style={s.shade}>
          <View style={[s.sheet, { height: "82%" }]}>
            <View style={s.between}>
              <Pressable
                style={s.icon}
                accessibilityLabel="بستن"
                onPress={() => setDetails(false)}
              >
                <X color="white" />
              </Pressable>
              <Text style={s.title}>{cars[key]}</Text>
            </View>
            {quote && (
              <Text style={s.note}>
                میانه قیمت {money(quote.median)} تومان •{" "}
                {new Date(quote.time).toLocaleTimeString("fa-IR")}
              </Text>
            )}
            <ScrollView style={{ flex: 1 }}>
              {quote?.items.map((item) => (
                <Pressable
                  key={item.link}
                  style={[s.between, s.ad]}
                  onPress={() => Linking.openURL(item.link)}
                >
                  <ArrowUpLeft color={mint} size={20} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.body}>{item.title}</Text>
                    <Text style={s.priceSmall}>{money(item.price)} تومان</Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
            <Pressable
              style={s.primary}
              onPress={() => Linking.openURL(urlFor(key))}
            >
              <Text style={s.action}>مشاهده در دیوار مشهد</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      {!!page && (
        <Modal visible onRequestClose={() => setPage("")}>
          <View style={s.root}>
            <View style={[s.between, { padding: 16 }]}>
              <Text style={s.body} onPress={() => setPage("")}>
                بستن
              </Text>
              <Text
                style={s.link}
                onPress={() => browser.current?.injectJavaScript(readCards)}
              >
                محاسبه از این صفحه
              </Text>
            </View>
            {!!pageError && <Text style={s.body}>{pageError}</Text>}
            <WebView
              ref={browser}
              source={{ uri: urlFor(page) }}
              startInLoadingState
              onShouldStartLoadWithRequest={(request) =>
                request.url === urlFor(page)
              }
              onMessage={({ nativeEvent }) => {
                if (nativeEvent.url !== urlFor(page)) return;
                try {
                  importPage(nativeEvent.data, page);
                  setRefresh((n) => n + 1);
                  setPage("");
                } catch {
                  setPageError("بعد از نمایش چند آگهی، دوباره محاسبه کن.");
                }
              }}
            />
          </View>
        </Modal>
      )}

      {ready && device && (
        <Camera
          style={StyleSheet.absoluteFill}
          device={device}
          format={format}
          isActive={active && !page && !editing && !details}
          torch={torch && device.hasTorch ? "on" : "off"}
          frameProcessor={locked ? undefined : processor}
          pixelFormat="yuv"
        />
      )}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg height="100%" width="100%">
          <Defs>
            <LinearGradient id="glass" x1="0%" y1="0%" x2="0%" y2="100%">
              {[
                ["0", 0.88],
                [".25", 0.08],
                [".5", 0],
                [".8", 0.72],
                ["1", 1],
              ].map(([offset, opacity]) => (
                <Stop
                  key={offset}
                  offset={String(offset)}
                  stopColor="#061113"
                  stopOpacity={Number(opacity)}
                />
              ))}
            </LinearGradient>
          </Defs>
          <Rect height="100%" width="100%" fill="url(#glass)" />
        </Svg>
      </View>
      <View style={[s.between, s.top]}>
        <View style={s.row}>
          <ScanLine size={28} color={mint} />
          <Text style={s.logo}>
            Car<Text style={{ color: mint }}>Lens</Text>
          </Text>
        </View>
        <View style={s.row}>
          {saved && (
            <Pressable
              style={s.icon}
              accessibilityLabel="پاک کردن اصلاحات"
              onPress={() =>
                Alert.alert("اصلاحات محلی پاک شوند؟", "", [
                  { text: "لغو" },
                  { text: "پاک کردن", onPress: () => void saveExamples([]) },
                ])
              }
            >
              <Trash2 size={19} color="white" />
            </Pressable>
          )}
          {ready && device?.hasTorch && (
            <Pressable
              style={s.icon}
              accessibilityLabel="چراغ قوه"
              onPress={() => setTorch((v) => !v)}
            >
              {torch ? (
                <FlashlightOff color={mint} size={20} />
              ) : (
                <Flashlight color="white" size={20} />
              )}
            </Pressable>
          )}
          {ready && (
            <Pressable
              style={s.icon}
              accessibilityLabel={paused || manual ? "ادامه اسکن" : "توقف اسکن"}
              onPress={() => (paused || manual ? resume() : setPaused(true))}
            >
              {paused || manual ? (
                <Play color={mint} size={20} />
              ) : (
                <Pause color="white" size={20} />
              )}
            </Pressable>
          )}
        </View>
      </View>
      <View style={s.center} pointerEvents="none">
        {ready ? (
          <Finder scanning={!locked && !detected} />
        ) : (
          <View style={s.cameraSign}>
            <CameraIcon color={mint} size={52} strokeWidth={1.5} />
          </View>
        )}
      </View>
      <View style={[s.sheet, s.panel, { maxHeight: height * 0.48 }]}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ gap: 10 }}
        >
          <View style={s.between}>
            <View style={s.row}>
              <MapPin size={15} color={mint} />
              <Text style={s.note}>مشهد</Text>
            </View>
            {ready && (
              <View style={s.row}>
                <Text style={s.status}>
                  {manual
                    ? "اصلاح شده"
                    : paused
                    ? "توقف اسکن"
                    : score === "local"
                    ? "تشخیص محلی"
                    : score
                    ? "امتیاز مدل " + money(Number(score)) + "٪"
                    : "اسکن زنده"}
                </Text>
                <View
                  style={[s.dot, locked && { backgroundColor: "#9BAAAB" }]}
                />
              </View>
            )}
          </View>
          {!ready ? (
            <>
              <Text style={s.title}>
                {hasPermission ? "در انتظار دوربین" : "تشخیص خودرو با دوربین"}
              </Text>
              <Text style={s.body}>
                تصویر روی گوشی پردازش می‌شه. برای قیمت روز به اینترنت نیاز داری.
              </Text>
              {!hasPermission && (
                <Pressable
                  style={s.primary}
                  onPress={async () => {
                    if (!(await requestPermission())) Linking.openSettings();
                  }}
                >
                  <CameraIcon color="#06241C" size={20} />
                  <Text style={s.action}>فعال کردن دوربین</Text>
                </Pressable>
              )}
            </>
          ) : (
            <>
              <View style={s.between}>
                {features && !manual ? (
                  <Pressable
                    style={s.icon}
                    accessibilityLabel="اصلاح تشخیص"
                    onPress={field}
                  >
                    <PencilLine color={mint} size={18} />
                  </Pressable>
                ) : (
                  <View />
                )}
                <Text
                  style={[s.title, { flex: 1 }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {title}
                </Text>
              </View>
              {!key && (
                <Text style={s.body}>
                  {detected
                    ? "برای قیمت دقیق‌تر، تیپ خودرو رو وارد کن."
                    : paused
                    ? "برای ادامه، دکمه پخش رو بزن."
                    : "خودرو رو کامل داخل کادر بگیر و یک لحظه ثابت نگه دار."}
                </Text>
              )}
              {!key && !!detected && (
                <Pressable style={s.primary} onPress={field}>
                  <Text style={s.action}>وارد کردن تیپ</Text>
                </Pressable>
              )}
              {!!key &&
                (error ? (
                  <>
                    <View style={s.between}>
                      <Pressable
                        style={s.icon}
                        accessibilityLabel="تلاش دوباره"
                        onPress={() => setRefresh((n) => n + 1)}
                      >
                        <RotateCcw size={19} color={mint} />
                      </Pressable>
                      <Text style={s.body}>{error}</Text>
                    </View>
                    <Pressable
                      style={s.primary}
                      onPress={() => {
                        setPageError("");
                        setPage(key);
                      }}
                    >
                      <ArrowUpLeft color="#06241C" size={20} />
                      <Text style={s.action}>خواندن قیمت از دیوار</Text>
                    </Pressable>
                  </>
                ) : quote ? (
                  <>
                    <View style={s.between}>
                      <Text style={s.note}>تومان</Text>
                      <Text style={s.note}>بازه قیمت آگهی‌ها</Text>
                    </View>
                    <View style={s.range}>
                      <Text
                        style={s.price}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                      >
                        {money(quote.max)}
                      </Text>
                      <Text style={s.note}>تا</Text>
                      <Text
                        style={s.price}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                      >
                        {money(quote.min)}
                      </Text>
                    </View>
                    <Pressable
                      style={s.primary}
                      onPress={() => setDetails(true)}
                    >
                      <ChevronLeft color="#06241C" size={20} />
                      <Text style={s.action}>
                        بررسی {money(quote.items.length)} آگهی
                      </Text>
                      <ChartNoAxesColumn size={18} color="#06241C" />
                    </Pressable>
                  </>
                ) : (
                  <View style={s.row}>
                    <ActivityIndicator color={mint} />
                    <Text style={s.body}>دریافت قیمت از دیوار…</Text>
                  </View>
                ))}
            </>
          )}
        </ScrollView>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#081214", direction: "ltr" },
  top: { padding: 20 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  between: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  icon: {
    height: 44,
    width: 44,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#102122ce",
    borderColor: "#ffffff29",
    borderWidth: 1,
  },
  logo: { fontSize: 24, color: "white", letterSpacing: -1, fontWeight: "900" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  cameraSign: {
    width: 116,
    height: 116,
    borderRadius: 58,
    backgroundColor: "#112B28",
    alignItems: "center",
    justifyContent: "center",
    borderColor: "#265547",
    borderWidth: 1,
  },
  finder: {
    width: "86%",
    height: "68%",
    maxHeight: 280,
    justifyContent: "center",
  },
  corner: {
    position: "absolute",
    width: 36,
    height: 36,
    borderColor: mint,
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderTopLeftRadius: 18,
  },
  beam: { width: "100%" },
  shade: { flex: 1, justifyContent: "flex-end", backgroundColor: "#030a0cbf" },
  sheet: {
    backgroundColor: "#101D20",
    padding: 22,
    borderTopRightRadius: 30,
    borderTopLeftRadius: 30,
    gap: 16,
  },
  panel: {
    backgroundColor: "#0b171af7",
    margin: 14,
    padding: 20,
    borderRadius: 30,
    borderColor: "#ffffff26",
    borderWidth: 1,
  },
  title: {
    fontFamily: bold,
    fontSize: 23,
    color: "#FAFFFD",
    textAlign: "right",
  },
  body: {
    fontFamily: regular,
    fontSize: 15,
    lineHeight: 26,
    color: "#C3CFCE",
    textAlign: "right",
  },
  note: {
    fontFamily: regular,
    fontSize: 13,
    color: "#B5C4C4",
    textAlign: "right",
  },
  link: { fontFamily: bold, color: mint, fontSize: 15 },
  status: { fontFamily: bold, fontSize: 13, color: mint },
  dot: { height: 8, width: 8, borderRadius: 4, backgroundColor: mint },
  primary: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 10,
    minHeight: 52,
    borderRadius: 18,
    backgroundColor: mint,
    marginTop: 4,
  },
  action: { fontFamily: bold, fontSize: 16, color: "#06241C" },
  input: {
    fontFamily: regular,
    textAlign: "right",
    color: "white",
    fontSize: 17,
    backgroundColor: "#1B2C30",
    padding: 14,
    borderRadius: 15,
  },
  range: { flexDirection: "row", alignItems: "center", gap: 6 },
  price: {
    fontFamily: bold,
    fontSize: 22,
    color: mint,
    flex: 1,
    textAlign: "center",
  },
  priceSmall: {
    fontFamily: bold,
    fontSize: 16,
    color: mint,
    textAlign: "right",
  },
  ad: { paddingVertical: 14, borderTopWidth: 1, borderColor: "#294044" },
});
