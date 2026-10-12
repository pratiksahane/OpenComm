import crypto from "crypto";

export function generateOtp(length = 5): string {
  const min = Math.pow(10, length - 1);
  const max = Math.pow(10, length) - 1;

  return crypto.randomInt(min, max + 1).toString();
}

export function hashOtp(otp: string): string {
  return crypto
    .createHash("sha256")
    .update(otp)
    .digest("hex");
}

export function verifyOtpHash(
  otp: string,
  otpHash: string
): boolean {
  return hashOtp(otp) === otpHash;
}