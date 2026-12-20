import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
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
  VisionCameraProxy,
  runAtTargetFps,
  useCameraDevice,
  useCameraPermission,
  useFrameProcessor,
} from "react-native-vision-camera";
import { Worklets } from "react-native-worklets-core";
import { WebView } from "react-native-webview";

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
  min: number;
  max: number;
  median: number;
  time: number;
  items: { title: string; price: number; link: string }[];
};
const money = (price: number) => price.toLocaleString("fa-IR");

export default function App() {
  const device = useCameraDevice("back");
  const { hasPermission, requestPermission } = useCameraPermission();
  const [active, setActive] = useState(true);
  const [manual, setManual] = useState("");
  const [match, setMatch] = useState("");
  const [quote, setQuote] = useState<Quote>();
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [page, setPage] = useState("");
  const [pageError, setPageError] = useState("");
  const browser = useRef<WebView>(null);
  const streak = useRef({ key: "", count: 0 });
  const [detected, score] = match.split(":");
  const key = manual || detected;
  const report = useMemo(
    () =>
      Worklets.createRunOnJS((result: string) => {
        const name = result.split(":")[0];
        const last = streak.current;
        streak.current = {
          key: name,
          count: last.key === name ? last.count + 1 : 1,
        };
        if (streak.current.count >= 3) setMatch(result);
      }),
    []
  );
  const processor = useFrameProcessor(
    (frame) => {
      "worklet";
      runAtTargetFps(2, () => {
        "worklet";
        if (plugin) report(plugin.call(frame) as string);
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
          if (current) setError("قیمت در دسترس نیست • تلاش دوباره");
        });
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [key, refresh, active]);

  return (
    <View style={s.root}>
      {!!page && (
        <Modal visible onRequestClose={() => setPage("")}>
          <View style={s.root}>
            <View style={s.header}>
              <Text style={s.text} onPress={() => setPage("")}>
                بستن
              </Text>
              <Text
                style={s.link}
                onPress={() => browser.current?.injectJavaScript(readCards)}
              >
                محاسبه از این صفحه
              </Text>
            </View>
            {!!pageError && <Text style={s.text}>{pageError}</Text>}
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
      <StatusBar backgroundColor="#101819" barStyle="light-content" />
      <View style={s.header}>
        <Text style={s.logo}>CarLens</Text>
        <Text style={s.text}>مشهد • دیوار</Text>
      </View>
      <View style={s.camera}>
        {hasPermission && device ? (
          <Camera
            style={StyleSheet.absoluteFill}
            device={device}
            isActive={active && !page}
            frameProcessor={manual ? undefined : processor}
            pixelFormat="yuv"
          />
        ) : (
          <Pressable
            onPress={async () => {
              if (!(await requestPermission())) Linking.openSettings();
            }}
          >
            <Text style={s.link}>
              {hasPermission ? "در انتظار دوربین" : "فعال کردن دوربین"}
            </Text>
          </Pressable>
        )}
        {hasPermission && <View pointerEvents="none" style={s.target} />}
        <Text style={s.hint}>
          {manual
            ? "انتخاب دستی"
            : score
            ? "شباهت تصویری " + score + "٪"
            : "خودرو را وسط کادر قرار بده"}
        </Text>
      </View>
      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.row}
        >
          {["", ...Object.keys(cars)].map((id) => (
            <Pressable
              key={id}
              style={[s.chip, manual === id && s.selected]}
              onPress={() => {
                setManual(id);
                setMatch("");
                streak.current = { key: "", count: 0 };
              }}
            >
              <Text style={s.text}>{cars[id] || "خودکار"}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      <ScrollView style={s.panel}>
        <Text style={s.title}>{cars[key] || "تشخیص آزمایشی خودرو"}</Text>
        {!key && (
          <Text style={s.text}>
            برای دیدن قیمت می‌تونی مدل رو دستی انتخاب کنی.
          </Text>
        )}
        {!!key && (
          <>
            <Text style={s.link} onPress={() => Linking.openURL(urlFor(key))}>
              مشاهده در دیوار مشهد ↗
            </Text>
            {error ? (
              <>
                <Text
                  style={s.link}
                  onPress={() => {
                    setPageError("");
                    setPage(key);
                  }}
                >
                  خواندن قیمت از صفحه دیوار
                </Text>
                <Text style={s.text} onPress={() => setRefresh((n) => n + 1)}>
                  {error}
                </Text>
              </>
            ) : !quote ? (
              <Text style={s.text}>در حال دریافت قیمت…</Text>
            ) : (
              <>
                <Text style={s.title}>
                  {money(quote.min)} تا {money(quote.max)}
                </Text>
                <Text style={s.text}>تومان • میانه {money(quote.median)}</Text>
                <Text style={s.text}>
                  {quote.items.length} آگهی از سال‌های مختلف •{" "}
                  {new Date(quote.time).toLocaleTimeString("fa-IR")}
                </Text>
                {quote.items.map((item) => (
                  <Pressable
                    key={item.link}
                    style={s.ad}
                    onPress={() => Linking.openURL(item.link)}
                  >
                    <Text style={s.text}>{item.title}</Text>
                    <Text style={s.link}>{money(item.price)} تومان</Text>
                  </Pressable>
                ))}
              </>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#101819" },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    padding: 16,
    alignItems: "center",
  },
  logo: { color: "#70f2c1", fontSize: 24, fontWeight: "900" },
  camera: {
    height: "43%",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#070c0d",
  },
  target: {
    position: "absolute",
    width: "78%",
    height: "70%",
    borderRadius: 24,
    borderColor: "#70f2c1",
    borderWidth: 2,
  },
  hint: {
    position: "absolute",
    bottom: 6,
    color: "white",
    backgroundColor: "#101819dd",
    padding: 6,
    borderRadius: 8,
  },
  row: { padding: 12, gap: 8 },
  chip: {
    backgroundColor: "#253335",
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 5,
  },
  selected: { backgroundColor: "#16674e" },
  panel: { flex: 1, paddingHorizontal: 18 },
  title: {
    fontSize: 20,
    color: "white",
    fontWeight: "bold",
    textAlign: "right",
    marginVertical: 4,
  },
  text: { color: "#e0eeee", textAlign: "right", lineHeight: 26 },
  link: { color: "#70f2c1", textAlign: "right", lineHeight: 30 },
  ad: { borderTopWidth: 1, borderColor: "#304344", paddingVertical: 10 },
});
