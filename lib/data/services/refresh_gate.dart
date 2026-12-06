/// Decides when a list really needs to ask the server again.
///
/// A screen that is opened, left and opened again should not re-download the
/// same data each time. A gate says "refresh" only when:
/// - this data was never loaded, or
/// - it is older than [maxAge], or
/// - the app has changed something on the server since (any successful
///   POST / PATCH / DELETE bumps [dataVersion]), so a purchase, offer or
///   edit always shows up on the next visit.
/// Pull to refresh should still load directly, without asking the gate.
class RefreshGate {
  RefreshGate(this.maxAge);

  final Duration maxAge;
  DateTime? _loadedAt;
  int _loadedVersion = -1;

  static int _dataVersion = 0;
  static int get dataVersion => _dataVersion;

  /// Called by ApiClient after every successful write.
  static void markDataChanged() => _dataVersion++;

  bool get isStale =>
      _loadedAt == null ||
      _loadedVersion != _dataVersion ||
      DateTime.now().difference(_loadedAt!) > maxAge;

  /// Call when a load finished successfully.
  void markLoaded() {
    _loadedAt = DateTime.now();
    _loadedVersion = _dataVersion;
  }

  /// Take over another gate's state (a new controller for the same data).
  void adopt(RefreshGate other) {
    _loadedAt = other._loadedAt;
    _loadedVersion = other._loadedVersion;
  }

  /// Forget the last load (sign out, account switch).
  void reset() => _loadedAt = null;
}
