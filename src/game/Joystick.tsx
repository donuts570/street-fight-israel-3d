// On-screen joystick for phones and tablets. x: right +, y: down + (both -1..1).
import { useRef, useState } from 'react';

export default function Joystick({ onChange }: { onChange: (x: number, y: number) => void }) {
  const base = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const activeId = useRef<number | null>(null);

  function update(e: React.PointerEvent) {
    const rect = base.current!.getBoundingClientRect();
    const r = rect.width / 2;
    let x = (e.clientX - rect.left - r) / r;
    let y = (e.clientY - rect.top - r) / r;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    setKnob({ x, y });
    onChange(x, y);
  }
  function end() {
    activeId.current = null;
    setKnob({ x: 0, y: 0 });
    onChange(0, 0);
  }

  return (
    <div
      ref={base}
      className="sfJoy"
      onPointerDown={e => { activeId.current = e.pointerId; base.current!.setPointerCapture(e.pointerId); update(e); }}
      onPointerMove={e => { if (activeId.current === e.pointerId) update(e); }}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <div className="sfKnob" style={{ transform: `translate(${knob.x * 38}px, ${knob.y * 38}px)` }} />
    </div>
  );
}
