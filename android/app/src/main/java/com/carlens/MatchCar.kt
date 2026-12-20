package com.carlens

import android.content.res.AssetManager
import android.graphics.Bitmap
import android.graphics.Matrix
import com.mrousavy.camera.frameprocessors.Frame
import com.mrousavy.camera.frameprocessors.FrameProcessorPlugin
import org.json.JSONObject
import org.tensorflow.lite.Interpreter
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.sqrt

class MatchCar(private val assets: AssetManager) : FrameProcessorPlugin() {
    private val net by lazy {
        val bytes = assets.open("mobile.tflite").use { it.readBytes() }
        val model = ByteBuffer.allocateDirect(bytes.size).order(ByteOrder.nativeOrder())
        model.put(bytes).rewind()
        Interpreter(model)
    }

    private val samples by lazy {
        val json = JSONObject(assets.open("references.json").bufferedReader().use { it.readText() })
        json.keys().asSequence().associateWith { key ->
            val rows = json.getJSONArray(key)
            List(rows.length()) { i ->
                val row = rows.getJSONArray(i)
                FloatArray(1024) { row.getInt(it) / 10000f }
            }
        }
    }

    private val pixels = IntArray(224 * 224)
    private val input = ByteBuffer.allocateDirect(pixels.size * 12).order(ByteOrder.nativeOrder())
    private val output = arrayOf(FloatArray(1024))

    override fun callback(frame: Frame, params: Map<String, Any>?): String {
        val image = frame.imageProxy
        val source = image.toBitmap()
        val size = minOf(source.width, source.height)
        val transform = Matrix().apply {
            setScale(224f / size, 224f / size)
            postRotate(image.imageInfo.rotationDegrees.toFloat())
        }
        val crop = Bitmap.createBitmap(source, (source.width-size)/2, (source.height-size)/2,
            size, size, transform, true)
        crop.getPixels(pixels, 0, 224, 0, 0, 224, 224)
        crop.recycle()
        source.recycle()
        input.rewind()
        for (pixel in pixels) {
            input.putFloat(((pixel shr 16) and 255) / 127.5f - 1)
            input.putFloat(((pixel shr 8) and 255) / 127.5f - 1)
            input.putFloat((pixel and 255) / 127.5f - 1)
        }
        input.rewind()
        net.run(input, output)
        val vector = output[0]
        val norm = sqrt(vector.fold(0f) { sum, x -> sum + x*x }).coerceAtLeast(1e-6f)
        val ranked = samples.mapValues { (_, rows) ->
            rows.map { row ->
                var dot = 0f
                for (i in vector.indices) dot += vector[i] * row[i]
                dot / norm
            }.sortedDescending().take(3).average()
        }.entries.sortedByDescending { it.value }
        val best = ranked.first()
        if (best.value < 0.52 || best.value - ranked[1].value < 0.02) return ""
        return best.key + ":" + (best.value * 100).toInt()
    }
}
