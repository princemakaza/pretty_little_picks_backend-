import { createHash } from "node:crypto";
import {
  notificationParamString,
  notificationSignature,
  paymentSignature,
  pfEncode,
} from "./payfast-signature.js";

const md5 = (text: string) => createHash("md5").update(text).digest("hex");

describe("PayFast signatures", () => {
  it("encodes like PHP urlencode", () => {
    expect(pfEncode(" Pretty Little Picks ")).toBe("Pretty+Little+Picks");
    expect(pfEncode("O'Brien (Pty)!*~")).toBe("O%27Brien+%28Pty%29%21%2A%7E");
    expect(pfEncode("https://x.co/a?b=1&c")).toBe("https%3A%2F%2Fx.co%2Fa%3Fb%3D1%26c");
  });

  it("leaves blank fields out of the payment signature, in the given order", () => {
    const fields = { merchant_id: "10000100", name_last: " ", amount: "100.00", item_name: "Pack #1" };
    expect(paymentSignature(fields, "secret pass")).toBe(
      md5("merchant_id=10000100&amount=100.00&item_name=Pack+%231&passphrase=secret+pass"),
    );
    expect(paymentSignature(fields, "")).toBe(md5("merchant_id=10000100&amount=100.00&item_name=Pack+%231"));
  });

  it("keeps blank fields in a notification and stops at the signature", () => {
    const params = notificationParamString([
      ["m_payment_id", "PLP-AAAAAA"],
      ["name_last", ""],
      ["amount_gross", "100.00"],
      ["signature", "abc"],
    ]);
    expect(params).toBe("m_payment_id=PLP-AAAAAA&name_last=&amount_gross=100.00");
    expect(notificationSignature(params, "pass")).toBe(md5(`${params}&passphrase=pass`));
  });
});
