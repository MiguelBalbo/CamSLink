import CoreGraphics
import ExpoModulesCore
import UIKit

/// Average relative luminance (0 = black, 1 = white) of the image at a URL.
/// The image is drawn into an 8×8 bitmap and the pixels are averaged.
public class ImageLumaModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ImageLuma")

    AsyncFunction("averageLuminance") { (url: URL, promise: Promise) in
      var request = URLRequest(url: url)
      request.timeoutInterval = 10
      URLSession.shared.dataTask(with: request) { data, _, _ in
        guard let data, let image = UIImage(data: data)?.cgImage else {
          promise.resolve(nil)
          return
        }
        promise.resolve(ImageLumaModule.luminance(of: image))
      }.resume()
    }
  }

  static func luminance(of image: CGImage) -> Double? {
    let side = 8
    var pixels = [UInt8](repeating: 0, count: side * side * 4)
    let drawn: Bool = pixels.withUnsafeMutableBytes { raw in
      guard let ctx = CGContext(
        data: raw.baseAddress, width: side, height: side, bitsPerComponent: 8, bytesPerRow: side * 4,
        space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
      ) else { return false }
      ctx.interpolationQuality = .medium
      ctx.draw(image, in: CGRect(x: 0, y: 0, width: side, height: side))
      return true
    }
    guard drawn else { return nil }
    var sum = 0.0
    for i in stride(from: 0, to: pixels.count, by: 4) {
      sum += 0.2126 * Double(pixels[i]) + 0.7152 * Double(pixels[i + 1]) + 0.0722 * Double(pixels[i + 2])
    }
    return sum / Double(side * side) / 255.0
  }
}
