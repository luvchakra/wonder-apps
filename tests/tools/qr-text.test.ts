import assert from "node:assert/strict";
import { test } from "node:test";
import { contrast, qrText } from "@/lib/tools/qr-text";

test("links get https only when they have no scheme", () => {
  assert.equal(qrText("link", { link: " wonderapps.biz/tools " }), "https://wonderapps.biz/tools");
  assert.equal(qrText("link", { link: "http://a.in" }), "http://a.in");
  assert.equal(qrText("link", { link: "shop.example.com:8080/x" }), "https://shop.example.com:8080/x");
  assert.throws(() => qrText("link", { link: "hello" }), /web address/);
  assert.throws(() => qrText("link", { link: "two words.com" }), /web address/);
  assert.throws(() => qrText("link", { link: "javascript:alert(1)" }), /won’t open/);
});

test("UPI codes keep the @ and check the amount", () => {
  assert.equal(qrText("upi", { upi: "shop@okbank", payee: "Asha & Sons", amount: "1,250.50" }), "upi://pay?pa=shop@okbank&pn=Asha%20%26%20Sons&am=1250.50&cu=INR");
  assert.equal(qrText("upi", { upi: "shop@okbank" }), "upi://pay?pa=shop@okbank&pn=shop&cu=INR");
  assert.throws(() => qrText("upi", { upi: "shop@okbank", amount: "ten" }), /number/);
  assert.throws(() => qrText("upi", { upi: "9876543210" }), /name@bank/);
});

test("WiFi names and passwords are escaped, and spaces in them kept", () => {
  assert.equal(qrText("wifi", { network: "Cafe;1", password: "a:b\\c " }), "WIFI:T:WPA;S:Cafe\\;1;P:a\\:b\\\\c ;;");
  assert.equal(qrText("wifi", { network: "Open" }), "WIFI:T:nopass;S:Open;;");
});

test("WhatsApp, contact and email", () => {
  assert.equal(qrText("whatsapp", { number: "+91 98765-43210", message: "Hi there" }), "https://wa.me/919876543210?text=Hi%20there");
  assert.throws(() => qrText("whatsapp", { number: "12" }), /country code/);
  assert.throws(() => qrText("whatsapp", { number: "98765 43210" }), /\+ and the country code/);
  assert.equal(qrText("whatsapp", { number: "+65 9123 4567" }), "https://wa.me/6591234567");
  assert.equal(qrText("contact", { name: "Asha, R", mobile: "+911234" }), "BEGIN:VCARD\nVERSION:3.0\nN:;Asha\\, R;;;\nFN:Asha\\, R\nTEL;TYPE=CELL:+911234\nEND:VCARD");
  assert.equal(qrText("email", { to: "a@b.co", subject: "Hi & bye" }), "mailto:a@b.co?subject=Hi%20%26%20bye");
});

test("contrast tells dark on light from the reverse", () => {
  assert.equal(Math.round(contrast("#000000", "#ffffff").ratio), 21);
  assert.equal(contrast("#ffffff", "#000000").darkOnLight, false);
});
