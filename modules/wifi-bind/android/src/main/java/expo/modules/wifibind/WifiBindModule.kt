package expo.modules.wifibind

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The camera's soft AP has no internet, so Android may keep mobile data as the
 * default network and route the app's traffic (images, VLC stream) there.
 * Binding the process to the Wi-Fi network sends everything to the camera.
 */
class WifiBindModule : Module() {
  private val connectivityManager: ConnectivityManager
    get() = (appContext.reactContext ?: throw Exceptions.ReactContextLost())
      .getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager

  override fun definition() = ModuleDefinition {
    Name("WifiBind")

    Function("bindToWifi") {
      val cm = connectivityManager
      val wifi = cm.allNetworks.firstOrNull { n ->
        cm.getNetworkCapabilities(n)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true
      } ?: return@Function false
      cm.bindProcessToNetwork(wifi)
    }

    Function("unbind") {
      connectivityManager.bindProcessToNetwork(null)
    }
  }
}
