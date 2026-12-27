import { PartnerInvoice } from '../data/services';

// رسم الفاتورة كصورة مباشرة، من غير المرور بنافذة الطباعة
export async function downloadInvoiceImage(inv: PartnerInvoice, showCustomer: boolean): Promise<void> {
  const logo = new Image();
  logo.src = '/logo.png';
  await Promise.all([logo.decode().catch(() => {}), document.fonts?.load('700 28px Cairo').catch(() => {})]);

  const W = 900;
  const rowH = 80;
  const H = 440 + inv.items.length * rowH;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d')!;
  c.direction = 'rtl';
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, W, H);

  const text = (t: string, x: number, y: number, size = 24, color = '#0A1F4D', align: CanvasTextAlign = 'right') => {
    c.font = `700 ${size}px Cairo, Tahoma, Arial, sans-serif`;
    c.fillStyle = color;
    c.textAlign = align;
    c.fillText(t, x, y, align === 'right' ? x - 40 : W - 80);
  };
  const line = (y: number) => {
    c.fillStyle = '#D9E4F5';
    c.fillRect(40, y, W - 80, 2);
  };
  const money = (n: number) => `${n.toLocaleString('ar-EG')} ج.م`;

  if (logo.naturalWidth) c.drawImage(logo, W - 150, 30, 110, 110);
  text(inv.shopName, W - 170, 75, 36);
  if (inv.shopPhone) text(inv.shopPhone, W - 170, 120, 22);
  text(`فاتورة ${inv.invoiceCode}`, 40, 75, 24, '#0B57C2', 'left');
  text(new Date(inv.createdAt).toLocaleDateString('ar-EG'), 40, 115, 22, '#0A1F4D', 'left');
  line(160);

  let y = 205;
  if (showCustomer) {
    text(`العميل: ${inv.customerName || '—'}`, W - 40, y);
    if (inv.customerPhone) text(inv.customerPhone, 40, y, 22, '#0A1F4D', 'left');
  }
  y += 30;
  line(y);
  for (const item of inv.items) {
    text(item.title, W - 40, y + 35, 23);
    text(`${item.quantity} ${item.unit} × ${money(item.unitPrice)}`, W - 40, y + 68, 19, '#5B626D');
    text(money(item.lineTotal), 40, y + 52, 23, '#0A1F4D', 'left');
    y += rowH;
    line(y);
  }
  c.fillStyle = '#0A1F4D';
  c.fillRect(40, y + 25, W - 80, 80);
  text(`الإجمالي: ${money(inv.totalAmount)}`, W - 70, y + 77, 32, '#ffffff');
  text('شكراً لتعاملكم معنا — شبكة الماسة', W / 2, y + 160, 22, '#5B626D', 'center');

  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  if (!blob) throw new Error('image');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `فاتورة-${inv.invoiceCode}.png`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
