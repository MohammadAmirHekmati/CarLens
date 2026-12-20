package com.carlens

import android.content.res.AssetManager
import android.graphics.Bitmap
import android.graphics.Matrix
import android.graphics.RectF
import com.mrousavy.camera.frameprocessors.Frame
import com.mrousavy.camera.frameprocessors.FrameProcessorPlugin
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.exp
import kotlin.math.sqrt
import org.tensorflow.lite.Interpreter

class MatchCar(private val assets: AssetManager) : FrameProcessorPlugin() {
    private fun load(name: String): Interpreter {
        val bytes = assets.open(name).use { it.readBytes() }
        val buffer = ByteBuffer.allocateDirect(bytes.size).order(ByteOrder.nativeOrder())
        buffer.put(bytes).rewind()
        return Interpreter(buffer, Interpreter.Options().setNumThreads(3))
    }

    private val detector by lazy { load("detect.tflite") }
    private val classifier by lazy { load("sivd.tflite") }
    private val pixels = IntArray(300 * 300)
    private val rgb = ByteBuffer.allocateDirect(300 * 300 * 3).order(ByteOrder.nativeOrder())
    private val input = ByteBuffer.allocateDirect(224 * 224 * 12).order(ByteOrder.nativeOrder())
    private val boxes = Array(1) { Array(10) { FloatArray(4) } }
    private val classes = arrayOf(FloatArray(10))
    private val scores = arrayOf(FloatArray(10))
    private val count = FloatArray(1)
    private val logits = arrayOf(FloatArray(29))
    private val embedding = arrayOf(FloatArray(1280))
    private val mirroredLogits = arrayOf(FloatArray(29))
    private val mirroredEmbedding = arrayOf(FloatArray(1280))

    private fun locate(image: Bitmap): RectF? {
        val scaled = Bitmap.createScaledBitmap(image, 300, 300, true)
        scaled.getPixels(pixels, 0, 300, 0, 0, 300, 300)
        if (scaled !== image) scaled.recycle()
        rgb.rewind()
        for (pixel in pixels) {
            rgb.put((pixel shr 16).toByte())
            rgb.put((pixel shr 8).toByte())
            rgb.put(pixel.toByte())
        }
        rgb.rewind()
        detector.runForMultipleInputsOutputs(arrayOf<Any>(rgb),
            mutableMapOf<Int, Any>(0 to boxes, 1 to classes, 2 to scores, 3 to count))
        var best = 0f
        var selected: RectF? = null
        for (i in 0 until count[0].toInt().coerceAtMost(10)) {
            // COCO zero-based car and truck classes include pickups.
            val type = classes[0][i].toInt()
            if ((type != 2 && type != 7) || scores[0][i] < 0.45f) continue
            val (top, left, bottom, right) = boxes[0][i]
            val box = RectF(left, top, right, bottom)
            if (!box.intersect(0f, 0f, 1f, 1f)) continue
            val area = box.width() * box.height()
            if (area < 0.035f) continue
            val dx = 2 * box.centerX() - 1
            val dy = 2 * box.centerY() - 1
            val rank = scores[0][i] * area / (1 + dx * dx + dy * dy)
            if (rank > best) {
                selected = box
                best = rank
            }
        }
        return selected
    }

    private fun classify(image: Bitmap, box: RectF): String {
        box.inset(-0.08f * box.width(), -0.08f * box.height())
        box.intersect(0f, 0f, 1f, 1f)
        val left = (box.left * image.width).toInt()
        val top = (box.top * image.height).toInt()
        val crop = Bitmap.createBitmap(image, left, top,
            (box.right * image.width).toInt() - left, (box.bottom * image.height).toInt() - top)
        val resized = Bitmap.createScaledBitmap(crop, 224, 224, true)
        resized.getPixels(pixels, 0, 224, 0, 0, 224, 224)
        if (resized !== crop) resized.recycle()
        if (crop !== image) crop.recycle()
        infer(false, logits, embedding)
        infer(true, mirroredLogits, mirroredEmbedding)
        val values = logits[0]
        for (i in values.indices) values[i] = (values[i] + mirroredLogits[0][i]) / 2f
        val best = values.indices.maxBy { values[it] }
        val confidence = 1.0 / values.sumOf { exp((it - values[best]).toDouble()) }
        if (confidence < 0.80) return ""
        // Keep the original view for compatibility with saved corrections.
        val features = embedding[0]
        val norm = sqrt(features.fold(0f) { sum, x -> sum + x*x }).coerceAtLeast(1e-6f)
        val vector = features.joinToString(",") { (it * 10000 / norm).toInt().toString() }
        return "$best:${(confidence * 100).toInt()}:$vector"
    }

    private fun infer(mirror: Boolean, scoresOut: Array<FloatArray>, featuresOut: Array<FloatArray>) {
        input.rewind()
        for (row in 0 until 224) for (column in 0 until 224) {
            val pixel = pixels[row * 224 + (if (mirror) 223 - column else column)]
            input.putFloat((((pixel shr 16) and 255) / 255f - .485f) / .229f)
            input.putFloat((((pixel shr 8) and 255) / 255f - .456f) / .224f)
            input.putFloat(((pixel and 255) / 255f - .406f) / .225f)
        }
        input.rewind()
        classifier.runForMultipleInputsOutputs(arrayOf<Any>(input),
            mutableMapOf<Int, Any>(0 to scoresOut, 1 to featuresOut))
    }

    override fun callback(frame: Frame, params: Map<String, Any>?): String {
        val proxy = frame.imageProxy
        val source = proxy.toBitmap()
        val side = minOf(source.width, source.height)
        val rotation = Matrix().apply { postRotate(proxy.imageInfo.rotationDegrees.toFloat()) }
        val image = Bitmap.createBitmap(source, (source.width-side)/2, (source.height-side)/2,
            side, side, rotation, true)
        if (source !== image) source.recycle()
        try {
            val box = locate(image) ?: return ""
            return classify(image, box)
        } finally {
            image.recycle()
        }
    }
}
