import { QRCodeSVG } from 'qrcode.react';

export interface QrCodeProps {
  /** What the code holds: the `otpauth://` address of the account's two-factor key. */
  readonly value: string;
  /** What a screen reader says about the picture. */
  readonly title: string;
}

/**
 * The QR code of the two-factor key, drawn in the browser (the secret never goes to a service that draws it). Black on white in BOTH
 * themes, on purpose (docs/design/account.md, round 3, and the one exception of the colour rule): a scanner needs that contrast, not
 * the page's tokens. It brings its own white margin of four modules, which is the quiet zone a scanner wants; the edge is the page's.
 */
export const QrCode = ({ value, title }: QrCodeProps) => (
  <div className="flex justify-center">
    <QRCodeSVG
      value={value}
      size={176}
      level="M"
      marginSize={4}
      bgColor="#FFFFFF"
      fgColor="#000000"
      title={title}
      className="rounded-alert border border-line-strong"
    />
  </div>
);
