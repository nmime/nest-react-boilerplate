import { useRouter } from '@tanstack/react-router';

/** The Mini App around this app, or null in a normal browser. */
export const useTelegram = () => useRouter().options.context.telegram;
