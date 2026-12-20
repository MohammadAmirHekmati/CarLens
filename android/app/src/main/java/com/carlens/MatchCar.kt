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

    private val weights by lazy {
        val rows = org.json.JSONArray(assets.open("weights.json").bufferedReader().use { it.readText() })
        List(rows.length()) { i ->
            val row = rows.getJSONArray(i)
            FloatArray(row.length()) { row.getDouble(it).toFloat() }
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

        val similarities = samples.values.flatMap { rows ->
            rows.map { row ->
                var dot = 0f
                for (i in vector.indices) dot += vector[i] * row[i]
                dot / norm
            }
        }
        val scores = weights.map { row ->
            var score = 0f
            for (i in row.indices) score += row[i] * similarities[i]
            score
        }
        val ranked = scores.indices.sortedByDescending { scores[it] }
        val best = ranked.first()
        if (scores[best] - scores[ranked[1]] < 0.2f) return ""
        val key = samples.keys.elementAt(best)
        val offset = samples.values.take(best).sumOf { it.size }
        val similarity = similarities.drop(offset).take(samples.getValue(key).size).maxOrNull() ?: 0f
        if (similarity < 0.5f) return ""
        return key + ":" + (similarity * 100).toInt()
    }
}
