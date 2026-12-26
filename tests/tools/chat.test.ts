import assert from "node:assert/strict";
import { test } from "node:test";
import { chatName, parseChat, people } from "../../src/lib/tools/chat-parse";

test("reads an Android export", () => {
  const chat = parseChat(
    [
      "12/05/2024, 9:41\u202fpm - Messages and calls are end-to-end encrypted. Only people in this chat can read them.",
      "12/05/2024, 9:42\u202fpm - Asha Rao: Reached: gate 4\nSee you at 10:30 - near the lift",
      "13/05/2024, 08:10 - Ravi: \u200eIMG-20240513-WA0003.jpg (file attached)",
      "The new sofa",
      "13/05/2024, 08:11 - Ravi: <Media omitted>",
      "13/05/2024, 08:12 - Asha changed the subject from “Trip: Goa” to “Trip: Kochi”",
      "13/05/2024, 08:13 - +91 98765 43210: 👍",
      "13/05/2024, 08:14 - Ravi: ",
    ].join("\r\n"),
  );
  assert.deepEqual(chat.map((m) => m.sender), [null, "Asha Rao", "Ravi", "Ravi", null, "+91 98765 43210", "Ravi"]);
  assert.deepEqual([chat[1].time, chat[1].text], ["9:42 pm", "Reached: gate 4\nSee you at 10:30 - near the lift"]);
  assert.deepEqual([chat[2].file, chat[2].text], ["IMG-20240513-WA0003.jpg", "The new sofa"]);
  assert.equal(chat[3].file, undefined);
  assert.deepEqual(people(chat), ["Ravi", "Asha Rao", "+91 98765 43210"]);
});

test("reads an iPhone export, and one in another language", () => {
  const chat = parseChat("\u200e[05/12/24, 9:41:22\u202fPM] ~\u202fAsha: hello\n\u200e[05/12/24, 9:41:30\u202fPM] ~\u202fAsha: \u200e<attached: 00000012-PHOTO-2024-12-05-21-41-30.jpg>\n[05.12.24, 21:42:01] Jörg: <Anhang: 00000013-VIDEO.mp4>\n2024-12-05, 9:43 p. m. - Luz: IMG-1.jpg (archivo adjunto)");
  assert.deepEqual(chat.map((m) => [m.date, m.time, m.sender, m.file ?? m.text]), [
    ["05/12/24", "9:41:22 PM", "~ Asha", "hello"],
    ["05/12/24", "9:41:30 PM", "~ Asha", "00000012-PHOTO-2024-12-05-21-41-30.jpg"],
    ["05.12.24", "21:42:01", "Jörg", "00000013-VIDEO.mp4"],
    ["2024-12-05", "9:43 p. m.", "Luz", "IMG-1.jpg"],
  ]);
});

test("names the chat, and finds nothing in other text", () => {
  assert.equal(chatName("WhatsApp Chat with Asha & Ravi.txt"), "Asha & Ravi");
  assert.equal(chatName("WhatsApp Chat - Family (2).zip"), "Family");
  assert.equal(chatName("_chat.txt"), null);
  assert.deepEqual(parseChat("Shopping list\nMilk: 2\n12 eggs"), []);
});
