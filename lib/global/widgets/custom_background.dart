import 'package:flutter/material.dart';

class CustomBackground extends StatelessWidget {
  final Widget? child;
  final Widget? bottomNavigationBar;
  final bool safeAreaTop;
  final bool safeAreaBottom;

  const CustomBackground({
    super.key,
    this.child,
    this.bottomNavigationBar,
    this.safeAreaTop = true,
    this.safeAreaBottom = true,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF02010A),
      extendBody: bottomNavigationBar != null,
      bottomNavigationBar: bottomNavigationBar,
      body: Stack(
        children: [
          // The glow is drawn with soft radial gradients instead of blurred
          // shadows plus a full-screen BackdropFilter: same look, but cheap
          // enough that two screens can animate during a route change without
          // dropping frames. Painted once and cached by the RepaintBoundary.
          const Positioned.fill(child: RepaintBoundary(child: _Glow())),

          // Content
          if (child != null)
            SafeArea(
              top: safeAreaTop,
              bottom: safeAreaBottom,
              child: child!,
            ),
        ],
      ),
    );
  }
}

class _Glow extends StatelessWidget {
  const _Glow();

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(builder: (context, box) {
      final w = box.maxWidth;
      final h = box.maxHeight;
      Widget blob({
        required double cx,
        required double cy,
        required double rx,
        required double ry,
        required Color color,
        required double alpha,
      }) {
        return Positioned(
          left: cx - rx,
          top: cy - ry,
          width: rx * 2,
          height: ry * 2,
          child: DecoratedBox(
            decoration: BoxDecoration(
              gradient: RadialGradient(
                colors: [
                  color.withValues(alpha: alpha),
                  color.withValues(alpha: alpha * 0.55),
                  color.withValues(alpha: 0),
                ],
                stops: const [0, 0.45, 1],
              ),
            ),
          ),
        );
      }

      return Stack(
        children: [
          const Positioned.fill(child: ColoredBox(color: Color(0xFF02010A))),
          // Right side pink/purple glow
          blob(cx: w + 40, cy: h * 0.2 + 280, rx: 460, ry: 560, color: const Color(0xFF4A1E4D), alpha: 0.95),
          // Bottom left deep blue glow
          blob(cx: 150, cy: h + 100, rx: 520, ry: 520, color: const Color(0xFF0A1435), alpha: 0.85),
          // Centre purple glow
          blob(cx: w * 0.2 + 150, cy: h * 0.4 + 150, rx: 380, ry: 380, color: const Color(0xFF1E0B36), alpha: 0.45),
          // Slight darkening, as before
          Positioned.fill(child: ColoredBox(color: Colors.black.withValues(alpha: 0.1))),
        ],
      );
    });
  }
}
