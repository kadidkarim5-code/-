import { useState } from 'react';

type Op = '+' | '-' | '×' | '÷' | null;

export function CalculatorApp() {
  const [display, setDisplay] = useState('0');
  const [prev, setPrev] = useState<number | null>(null);
  const [op, setOp] = useState<Op>(null);
  const [fresh, setFresh] = useState(true);

  const compute = (a: number, b: number, operator: Op): number => {
    if (operator === '+') return a + b;
    if (operator === '-') return a - b;
    if (operator === '×') return a * b;
    if (operator === '÷') return b === 0 ? 0 : a / b;
    return b;
  };

  const formatNum = (n: number): string => {
    if (!Number.isFinite(n)) return '0';
    return String(Number(n.toPrecision(10)));
  };

  const pushDigit = (d: string) => {
    if (fresh) {
      setDisplay(d === '.' ? '0.' : d);
      setFresh(false);
    } else if (d === '.' && display.includes('.')) {
      return;
    } else {
      setDisplay(display === '0' && d !== '.' ? d : display + d);
    }
  };

  const chooseOp = (nextOp: Exclude<Op, null>) => {
    const val = Number(display);
    if (prev !== null && op && !fresh) {
      const res = compute(prev, val, op);
      setPrev(res);
      setDisplay(formatNum(res));
    } else {
      setPrev(val);
    }
    setOp(nextOp);
    setFresh(true);
  };

  const equals = () => {
    if (prev === null || !op) return;
    const res = compute(prev, Number(display), op);
    setDisplay(formatNum(res));
    setPrev(null);
    setOp(null);
    setFresh(true);
  };

  const clear = () => {
    setDisplay('0');
    setPrev(null);
    setOp(null);
    setFresh(true);
  };

  const toggleSign = () => {
    if (display === '0') return;
    setDisplay(display.startsWith('-') ? display.slice(1) : `-${display}`);
  };

  const percent = () => {
    setDisplay(formatNum(Number(display) / 100));
  };

  const keys: Array<{ label: string; kind: 'fn' | 'op' | 'num'; action: () => void; wide?: boolean }> = [
    { label: 'C', kind: 'fn', action: clear },
    { label: '±', kind: 'fn', action: toggleSign },
    { label: '%', kind: 'fn', action: percent },
    { label: '÷', kind: 'op', action: () => chooseOp('÷') },
    { label: '7', kind: 'num', action: () => pushDigit('7') },
    { label: '8', kind: 'num', action: () => pushDigit('8') },
    { label: '9', kind: 'num', action: () => pushDigit('9') },
    { label: '×', kind: 'op', action: () => chooseOp('×') },
    { label: '4', kind: 'num', action: () => pushDigit('4') },
    { label: '5', kind: 'num', action: () => pushDigit('5') },
    { label: '6', kind: 'num', action: () => pushDigit('6') },
    { label: '-', kind: 'op', action: () => chooseOp('-') },
    { label: '1', kind: 'num', action: () => pushDigit('1') },
    { label: '2', kind: 'num', action: () => pushDigit('2') },
    { label: '3', kind: 'num', action: () => pushDigit('3') },
    { label: '+', kind: 'op', action: () => chooseOp('+') },
    { label: '0', kind: 'num', action: () => pushDigit('0'), wide: true },
    { label: '.', kind: 'num', action: () => pushDigit('.') },
    { label: '=', kind: 'op', action: equals },
  ];

  return (
    <div dir="ltr" className="flex h-full flex-col gap-2.5 text-white">
      <div className="flex flex-col items-end justify-end rounded-2xl bg-black/35 px-4 py-3">
        <span className="h-4 font-mono text-[11px] tabular-nums text-white/60">
          {prev !== null && op ? `${prev} ${op}` : ''}
        </span>
        <output
          aria-label="نتيجة الآلة الحاسبة"
          className="w-full truncate text-right font-mono text-3xl font-semibold tabular-nums"
        >
          {display}
        </output>
      </div>

      <div className="grid flex-1 grid-cols-4 gap-1.5">
        {keys.map((k) => (
          <button
            key={k.label}
            type="button"
            onClick={k.action}
            className={`${k.wide ? 'col-span-2' : ''} flex items-center justify-center rounded-xl text-base font-semibold transition-all active:scale-95 ${
              k.kind === 'op'
                ? op === k.label && fresh
                  ? 'bg-white text-amber-600'
                  : 'bg-amber-500 text-white hover:bg-amber-400'
                : k.kind === 'fn'
                  ? 'bg-white/25 text-white hover:bg-white/35'
                  : 'bg-black/35 text-white hover:bg-black/50'
            }`}
          >
            {k.label}
          </button>
        ))}
      </div>
    </div>
  );
}
