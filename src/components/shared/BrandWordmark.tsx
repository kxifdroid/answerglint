import Image from 'next/image';

export default function BrandWordmark({ className }: { className: string }) {
  return (
    <span className={'block ' + className}>
      <Image
        src="/answerglint-light.svg"
        alt="Answerglint"
        width={283}
        height={56}
        className="h-auto w-full dark:hidden"
        priority
      />
      <Image
        src="/answerglint-dark.svg"
        alt="Answerglint"
        width={283}
        height={56}
        className="hidden h-auto w-full dark:block"
        priority
      />
    </span>
  );
}
