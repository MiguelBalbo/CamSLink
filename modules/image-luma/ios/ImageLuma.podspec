Pod::Spec.new do |s|
  s.name           = 'ImageLuma'
  s.version        = '0.1.0'
  s.summary        = 'Average brightness of an image URL'
  s.description    = 'Used to pick a readable title color over photo thumbnails.'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift}"
end
