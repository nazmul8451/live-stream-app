/// The store version of this build, the part of `version:` in pubspec.yaml
/// before the `+`.
///
/// Dart cannot read the installed app's version without a native plugin, and a
/// new plugin would need a new store build before a Shorebird patch could use
/// it. So the version lives here as well. Change it together with pubspec.yaml
/// when you cut a new release; `test/app_version_test.dart` fails if they differ.
aaconst String kAppVersion = '1.0.7';
