import { type Context, GrammyError, type InlineKeyboard } from 'grammy';

/** Shows a screen: edits the message whose button was pressed, or sends a new one. */
export async function render(ctx: Context, text: string, keyboard?: InlineKeyboard): Promise<void> {
  if (ctx.callbackQuery?.message) {
    try {
      await ctx.editMessageText(text, { reply_markup: keyboard });
      return;
    } catch (error) {
      if (!(error instanceof GrammyError) || error.error_code !== 400) throw error;
      if (error.description.includes('message is not modified')) return;
      // Deleted, or too old to edit: the person still gets an answer.
    }
  }
  await ctx.reply(text, { reply_markup: keyboard });
}
