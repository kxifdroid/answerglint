'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, CirclePlay, Eye, EyeOff, LockKeyhole, X } from 'lucide-react';
import BrandWordmark from '@/components/shared/BrandWordmark';
import { isPlausibleApiKey, type ApiProvider } from '@/lib/apiKeyFormat';

const providers = {
  openai: { name: 'OpenAI', url: 'https://platform.openai.com/api-keys', prefix: 'sk-' },
  openrouter: { name: 'OpenRouter', url: 'https://openrouter.ai/settings/keys', prefix: 'sk-or-v1-' },
};
const demos = [
  { name: 'iLovePDF', domain: 'ilovepdf.com', media: '/demo/answerglint' },
  { name: 'Gallop', domain: 'gallopintelligence.ai', media: '/demo/gallop' },
] as const;

type Demo = typeof demos[number];

function DemoButtons({ active, onSelect }: { active: Demo | null; onSelect: (demo: Demo) => void }) {
  return (
    <div role="group" aria-label="Choose a walkthrough" className="grid grid-cols-2 gap-2">
      {demos.map((item) => (
        <button key={item.domain} type="button" onClick={() => onSelect(item)}
          aria-label={`Watch ${item.name} demo`} aria-pressed={active ? active === item : undefined}
          className={`flex min-h-11 items-center justify-center gap-2 rounded-xl border px-2 py-2 text-sm font-semibold transition focus-visible:outline-primary ${active === item
            ? 'border-primary bg-secondary text-primary'
            : 'border-border hover:border-primary hover:bg-muted'}`}>
          <CirclePlay size={18} className="shrink-0 text-primary" aria-hidden="true" />
          {item.name}
        </button>
      ))}
    </div>
  );
}

interface Props {
  provider: ApiProvider;
  onSave: (key: string) => void;
  onClose?: () => void;
  onRemove: () => void;
}

export default function ApiKeyDialog({ provider, onSave, onClose, onRemove }: Props) {
  const { name, url, prefix } = providers[provider];
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const [showKey, setShowKey] = useState(false);
  const [demo, setDemo] = useState<Demo | null>(null);
  const watching = demo !== null;
  const [videoState, setVideoState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [closing, setClosing] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => {
      window.clearTimeout(timer.current);
      element.close();
    };
  }, []);

  useEffect(() => {
    if (watching) back.current?.focus({ preventScroll: true });
    else if (window.matchMedia('(pointer: fine)').matches) input.current?.focus({ preventScroll: true });
    else dialog.current?.focus({ preventScroll: true });
  }, [watching]);

  function selectDemo(item: Demo) {
    if (item === demo) return;
    setShowKey(false);
    setError('');
    setVideoState('loading');
    setDemo(item);
  }

  function finish(action: () => void) {
    if (closing) return;
    setClosing(true);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) action();
    else timer.current = window.setTimeout(action, 150);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const key = input.current!.value.trim();
    if (!isPlausibleApiKey(key, provider)) {
      setError(`Enter a complete ${name} key starting with ${prefix} and no spaces.`);
      input.current!.focus();
      return;
    }
    if (location.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
      setError('Open AnswerGlint over HTTPS before entering a key.');
      return;
    }
    input.current!.value = '';
    finish(() => onSave(key));
  }

  return (
    <dialog ref={dialog} aria-labelledby="key-title" data-sentry-block
      onCancel={(event) => {
        event.preventDefault();
        if (demo) setDemo(null);
        else if (onClose) finish(onClose);
      }}
      className={`key-dialog outline-none m-auto max-h-[94dvh] w-[94vw] overflow-y-auto rounded-3xl border border-border bg-card text-card-foreground shadow-2xl ${demo ? 'max-w-5xl' : 'max-w-[880px]'} ${closing ? 'key-leaving' : ''}`}>
      {demo ? (
        <div className="p-3 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 id="key-title" className="font-semibold sm:text-lg">AnswerGlint demo</h2>
            <a href={demo.media + '.mp4'} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-sm text-primary hover:underline">
              Open video <ArrowUpRight size={16} />
            </a>
          </div>
          <div className="mb-3 max-w-sm">
            <DemoButtons active={demo} onSelect={selectDemo} />
          </div>
          <video key={demo.domain} className="aspect-video w-full rounded-xl bg-black" playsInline autoPlay controls
            poster={demo.media + '.jpg'} src={demo.media + '.mp4'}
            aria-label={`${demo.name} walkthrough with sample data and instrumental music`}
            onCanPlay={() => setVideoState('ready')} onError={() => setVideoState('error')} />
          <div role="status" className="mt-3 text-sm text-muted-foreground">
            {videoState === 'loading' ? 'Loading video…' : videoState === 'error'
              ? 'The video could not load. Try opening it in a new tab.'
              : `Sample data for ${demo.domain} · No API credits used`}
          </div>
          <button type="button" ref={back} onClick={() => setDemo(null)}
            className="mt-4 flex items-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground">
            <ArrowLeft size={16} /> Back to API key
          </button>
        </div>
      ) : (
        <div className="grid md:grid-cols-[.97fr_1.03fr]">
          <div className="key-intro relative overflow-hidden px-5 py-5 sm:px-9 md:py-9">
            <BrandWordmark className="mb-5 w-40 md:mb-8 md:w-44" />
            <h2 id="key-title" className="text-2xl font-semibold leading-tight tracking-tight md:text-[28px]">
              {onClose ? 'Manage API Key' : <>Welcome to <span className="whitespace-nowrap">AnswerGlint <span aria-hidden="true" className="text-lg">✨</span></span></>}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground md:text-base">
              {onClose ? 'Replace or remove your key for future requests. Jobs already running can still use the previous key until they finish or you stop them.'
                : 'Discover how AI-powered search engines perceive your brand.'}
            </p>
            <div className="mt-5 border-t border-primary/20 pt-4 md:mt-6 md:pt-6">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-primary"><LockKeyhole size={16} /> Your privacy matters</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Your key stays in this tab’s memory until you reload, sign out or remove it. Our server forwards it only to {name} over HTTPS and never saves it. Running jobs can use it until they finish or you stop them.
              </p>
              {!onClose && <p className="mt-2 text-sm text-muted-foreground">Change or remove it in Manage API Key.</p>}
            </div>
          </div>
          <div className="relative flex flex-col justify-center px-5 py-5 sm:px-9 md:py-9">
            {onClose && <button type="button" onClick={() => finish(onClose)} aria-label="Close"
              className="absolute right-3 top-2 rounded-full p-2 hover:bg-muted"><X size={18} /></button>}
            <h3 className="text-lg font-semibold tracking-tight">{onClose ? 'Replace your API key' : 'Enter your API key to get started'}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              AnswerGlint uses your key only when you analyze a website, generate queries or run an analysis. {name} bills your account for that usage.
            </p>
            <form className="mt-6" onSubmit={submit} autoComplete="off">
              <div className="flex flex-wrap items-center justify-between gap-1 text-sm font-medium">
                <label htmlFor="provider-key">{name} API key</label>
                <a href={url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-primary hover:underline">Get a key <ArrowUpRight size={15} /></a>
              </div>
              <div className="relative mt-2">
                <input ref={input} id="provider-key" type={showKey ? 'text' : 'password'} placeholder={prefix + '…'}
                  aria-invalid={!!error} aria-describedby={error ? 'key-error' : undefined}
                  autoComplete="off" autoCapitalize="none" spellCheck={false} data-sentry-mask
                  onChange={() => setError('')}
                  className="h-12 w-full rounded-xl border border-input bg-background pl-4 pr-12 font-mono outline-none focus:border-primary focus:ring-4 focus:ring-primary/10" />
                <button type="button" aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  onClick={() => setShowKey(!showKey)} className="absolute inset-y-0 right-0 grid w-12 place-items-center text-muted-foreground hover:text-foreground">
                  {showKey ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {error && <p id="key-error" role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{error}</p>}
              <button type="submit" disabled={closing}
                className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-3 py-3 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90">
                {closing ? 'Please wait…' : onClose ? 'Use new key' : 'Continue to AnswerGlint'} <ArrowRight size={17} />
              </button>
            </form>
            {onClose ? (
              <button type="button" onClick={() => finish(onRemove)} className="mt-5 rounded-lg p-2 text-sm font-medium text-red-700 hover:bg-muted dark:text-red-300">Remove API key</button>
            ) : (
              <>
                <div className="my-4 flex items-center gap-3 text-sm text-muted-foreground">
                  <hr className="flex-1" /> No API key? Watch a demo <hr className="flex-1" />
                </div>
                <DemoButtons active={null} onSelect={selectDemo} />
              </>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
