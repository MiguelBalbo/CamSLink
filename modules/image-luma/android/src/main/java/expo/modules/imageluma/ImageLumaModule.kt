package expo.modules.imageluma

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.net.HttpURLConnection
import java.net.URL

/** Average relative luminance (0 = black, 1 = white) of the image at a URL. */
class ImageLumaModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ImageLuma")

    AsyncFunction("averageLuminance") { url: String ->
      try {
        val conn = URL(url).openConnection() as HttpURLConnection
        conn.connectTimeout = 10000
        conn.readTimeout = 10000
        val bmp = conn.inputStream.use { BitmapFactory.decodeStream(it) } ?: return@AsyncFunction null
        val small = Bitmap.createScaledBitmap(bmp, 8, 8, true)
        var sum = 0.0
        for (y in 0 until 8) for (x in 0 until 8) {
          val c = small.getPixel(x, y)
          sum += 0.2126 * ((c shr 16) and 0xff) + 0.7152 * ((c shr 8) and 0xff) + 0.0722 * (c and 0xff)
        }
        sum / 64.0 / 255.0
      } catch (e: Exception) {
        null
      }
    }
  }
}
