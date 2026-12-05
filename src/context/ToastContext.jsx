import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react';

const DEFAULT_DURATION_MS = 2800;
const MAX_VISIBLE_TOASTS = 5;
const EXIT_ANIMATION_MS = 180;

const ToastContext = createContext(null);

const VARIANT_STYLES = {
  success: {
    Icon: CheckCircle2,
    container: 'border-emerald-200/90 bg-emerald-50/95 text-emerald-950',
    iconWrap: 'bg-emerald-100/90 text-emerald-700 ring-1 ring-emerald-200/80',
    titleText: 'text-emerald-700',
    bodyText: 'text-emerald-950',
    closeBtn: 'text-emerald-500 hover:bg-emerald-100/80 hover:text-emerald-800',
    track: 'bg-emerald-100',
    bar: 'bg-emerald-500',
    label: 'Success',
  },
  error: {
    Icon: AlertCircle,
    container: 'border-rose-200/90 bg-rose-50/95 text-rose-950',
    iconWrap: 'bg-rose-100/90 text-rose-700 ring-1 ring-rose-200/80',
    titleText: 'text-rose-700',
    bodyText: 'text-rose-950',
    closeBtn: 'text-rose-500 hover:bg-rose-100/80 hover:text-rose-800',
    track: 'bg-rose-100',
    bar: 'bg-rose-500',
    label: 'Error',
  },
  warning: {
    Icon: AlertTriangle,
    container: 'border-amber-200/90 bg-amber-50/95 text-amber-950',
    iconWrap: 'bg-amber-100/90 text-amber-700 ring-1 ring-amber-200/80',
    titleText: 'text-amber-700',
    bodyText: 'text-amber-950',
    closeBtn: 'text-amber-500 hover:bg-amber-100/80 hover:text-amber-800',
    track: 'bg-amber-100',
    bar: 'bg-amber-500',
    label: 'Warning',
  },
  info: {
    Icon: Info,
    container: 'border-indigo-200/90 bg-indigo-50/95 text-indigo-950',
    iconWrap: 'bg-indigo-100/90 text-indigo-700 ring-1 ring-indigo-200/80',
    titleText: 'text-indigo-700',
    bodyText: 'text-indigo-950',
    closeBtn: 'text-indigo-500 hover:bg-indigo-100/80 hover:text-indigo-800',
    track: 'bg-indigo-100',
    bar: 'bg-indigo-500',
    label: 'Notice',
  },
};

function ToastCard({ item, onDismiss }) {
  const style = VARIANT_STYLES[item.type] || VARIANT_STYLES.info;
  const { Icon } = style;

  const [entered, setEntered] = useState(false);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(100);

  const remainingRef = useRef(item.duration);
  const lastTickRef = useRef(performance.now());
  const rafRef = useRef(null);

  useEffect(() => {
    const enterFrame = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(enterFrame);
  }, []);

  useEffect(() => {
    if (item.exiting) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return undefined;
    }

    if (paused) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return undefined;
    }

    lastTickRef.current = performance.now();

    const tick = (now) => {
      const elapsed = now - lastTickRef.current;
      lastTickRef.current = now;
      remainingRef.current = Math.max(0, remainingRef.current - elapsed);

      const pct = item.duration > 0 ? (remainingRef.current / item.duration) * 100 : 0;
      setProgress(pct);

      if (remainingRef.current <= 0) {
        onDismiss(item.id);
        return;
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [item.duration, item.exiting, item.id, onDismiss, paused]);

  const title = item.title || style.label;

  return (
    <div
      role={item.type === 'error' ? 'alert' : 'status'}
      aria-live={item.type === 'error' ? 'assertive' : 'polite'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={`pointer-events-auto relative overflow-hidden rounded-2xl border shadow-[0_14px_34px_rgba(15,23,42,0.12)] backdrop-blur-xl transition-all duration-200 ease-out ${
        style.container
      } ${
        entered && !item.exiting
          ? 'translate-x-0 scale-100 opacity-100'
          : 'translate-x-6 scale-[0.98] opacity-0'
      }`}
    >
      <div className="flex items-start gap-3 px-4 py-3.5 pr-10">
        <div
          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${style.iconWrap}`}
        >
          <Icon size={16} />
        </div>

        <div className="min-w-0 flex-1">
          <p className={`text-[11px] font-bold uppercase tracking-[0.1em] ${style.titleText}`}>
            {title}
          </p>
          <p className={`mt-0.5 break-words text-[13px] font-medium leading-5 ${style.bodyText}`}>
            {item.message}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        aria-label="Dismiss notification"
        className={`absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-lg transition ${style.closeBtn}`}
      >
        <X size={14} />
      </button>

      <div className={`h-[3px] w-full ${style.track}`}>
        <div
          className={`h-full transition-none ${style.bar}`}
          style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
        />
      </div>
    </div>
  );
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timerId) => clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  const dismiss = useCallback((id) => {
    setToasts((prev) =>
      prev.map((item) => (item.id === id ? { ...item, exiting: true } : item))
    );

    if (timersRef.current.has(id)) {
      clearTimeout(timersRef.current.get(id));
    }

    const cleanupTimer = setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
      timersRef.current.delete(id);
    }, EXIT_ANIMATION_MS);

    timersRef.current.set(id, cleanupTimer);
  }, []);

  const show = useCallback(
    (type, message, options = {}) => {
      const text =
        typeof message === 'string' && message.trim()
          ? message.trim()
          : 'Action completed.';

      const duration =
        typeof options.duration === 'number' && options.duration > 0
          ? options.duration
          : DEFAULT_DURATION_MS;

      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      setToasts((prev) => {
        const next = [
          ...prev,
          {
            id,
            type,
            message: text,
            title: options.title || null,
            duration,
            exiting: false,
          },
        ];

        if (next.length > MAX_VISIBLE_TOASTS) {
          return next.slice(next.length - MAX_VISIBLE_TOASTS);
        }

        return next;
      });

      return id;
    },
    []
  );

  const api = useMemo(
    () => ({
      success: (message, options) => show('success', message, options),
      error: (message, options) => show('error', message, options),
      warning: (message, options) => show('warning', message, options),
      info: (message, options) => show('info', message, options),
      dismiss,
    }),
    [dismiss, show]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}

      <div
        aria-label="Notifications"
        className="pointer-events-none fixed right-4 top-4 z-[9999] flex w-[min(390px,calc(100vw-2rem))] flex-col gap-2.5"
      >
        {toasts.map((item) => (
          <ToastCard key={item.id} item={item} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider.');
  }
  return ctx;
}
