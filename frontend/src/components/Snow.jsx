import { useEffect, useRef } from "react";

/**
 * Snow — renders an animated snowfall canvas fixed behind everything.
 * Lightweight, no deps, requestAnimationFrame-based.
 */
export default function Snow() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");

    let W = window.innerWidth;
    let H = window.innerHeight;
    canvas.width  = W;
    canvas.height = H;

    const COUNT = Math.min(Math.floor((W * H) / 12000), 120);

    const flakes = Array.from({ length: COUNT }, () => ({
      x:    Math.random() * W,
      y:    Math.random() * H,
      r:    Math.random() * 2.8 + 0.6,
      speed: Math.random() * 0.6 + 0.2,
      wind:  (Math.random() - 0.5) * 0.25,
      alpha: Math.random() * 0.5 + 0.2,
    }));

    let raf;
    function draw() {
      ctx.clearRect(0, 0, W, H);
      flakes.forEach((f) => {
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(200, 220, 255, ${f.alpha})`;
        ctx.fill();

        f.y += f.speed;
        f.x += f.wind;
        if (f.y > H + 4) { f.y = -4; f.x = Math.random() * W; }
        if (f.x < -4)    { f.x = W + 4; }
        if (f.x > W + 4) { f.x = -4; }
      });
      raf = requestAnimationFrame(draw);
    }
    draw();

    const onResize = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width  = W;
      canvas.height = H;
    };
    window.addEventListener("resize", onResize);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", onResize); };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      id="snow-canvas"
      style={{
        position: "fixed",
        inset: 0,
        pointerEvents: "none",
        zIndex: 0,
      }}
    />
  );
}
