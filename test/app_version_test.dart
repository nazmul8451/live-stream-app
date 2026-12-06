import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:live_stream_app/core/app_version.dart';
import 'package:live_stream_app/data/services/app_update_service.dart';

void main() {
  test('kAppVersion matches pubspec.yaml', () {
    final pubspec = File('pubspec.yaml').readAsStringSync();
    final match = RegExp(r'^version:\s*([0-9.]+)', multiLine: true).firstMatch(pubspec);
    expect(match, isNotNull);
    expect(kAppVersion, match!.group(1));
  });

  test('compareVersions', () {
    expect(AppUpdateService.compareVersions('1.0.6', '1.0.7'), lessThan(0));
    expect(AppUpdateService.compareVersions('1.0.10', '1.0.9'), greaterThan(0));
    expect(AppUpdateService.compareVersions('1.1', '1.1.0'), 0);
    expect(AppUpdateService.compareVersions('2.0.0', '1.9.9'), greaterThan(0));
    expect(AppUpdateService.compareVersions('1.0.6', ''), greaterThan(0));
  });
}
