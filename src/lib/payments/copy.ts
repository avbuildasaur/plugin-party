/** Sentences a producer can see. The payment rail is not part of the sentence. */

const BANNED = /invoice|lightning|expire|vtxo|boarding/i;

export function paymentSentence(code: string, name = "They"): string {
  switch (code) {
    case "payee_away":
      return `${name} isn't around to receive this right now. Nothing has left your wallet.`;
    case "budget":
      return `${name} is getting a lot of tips right now. Try again shortly.`;
    case "payer_budget":
      return "Give it a few minutes and try again.";
    case "amount":
      return "That amount can't be sent. Nothing left your wallet.";
    case "jar":
      return "That tip jar isn't on. Nothing left your wallet.";
    case "self":
      return "That's you. Nothing left your wallet.";
    case "not_allowed":
      return "That payment isn't open yet. Nothing left your wallet.";
    case "price":
      return "Prices are updating. Try again in a minute.";
    case "short":
      return "There isn't enough in the wallet yet. Nothing left your wallet.";
    case "paid":
      return "Paid. This can't be undone.";
    case "pending":
      return "Keep this tab open for a moment.";
    case "failed":
      return "That didn't go through. Nothing left your wallet.";
    default:
      return "That didn't go through. Nothing left your wallet.";
  }
}

export function sentenceIsPlain(text: string): boolean {
  return !BANNED.test(text);
}
