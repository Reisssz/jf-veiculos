import { Injectable, inject } from '@angular/core';
import { formatCurrency } from '../utils/format';
import { AuthService } from './auth.service';

export interface ExportColumn<T> {
  header: string;
  value: (row: T) => string | number | null | undefined;
  /** currency/number columns stay numeric in XLSX and are right-aligned in PDF */
  kind?: 'text' | 'currency' | 'number';
}

export interface PdfOptions<T> {
  filename: string;
  title: string;
  subtitle?: string;
  columns: ExportColumn<T>[];
  rows: T[];
  summary?: [string, string][];
  orientation?: 'portrait' | 'landscape';
  /** Extra sections rendered before the table (e.g. DRE lines) */
  sections?: { title: string; rows: [string, string][] }[];
}

@Injectable({ providedIn: 'root' })
export class ExportService {
  private readonly auth = inject(AuthService);

  exportCsv<T>(filename: string, columns: ExportColumn<T>[], rows: T[]): void {
    const esc = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const cell = (col: ExportColumn<T>, row: T) => {
      const v = col.value(row);
      if (typeof v === 'number') return v.toLocaleString('pt-BR', { useGrouping: false, maximumFractionDigits: 2 });
      return esc(String(v ?? ''));
    };
    const lines = [columns.map((c) => esc(c.header)).join(';'), ...rows.map((r) => columns.map((c) => cell(c, r)).join(';'))];
    this.download(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), `${filename}.csv`);
  }

  async exportXlsx<T>(filename: string, columns: ExportColumn<T>[], rows: T[], sheetName = 'Dados'): Promise<void> {
    const XLSX = await import('xlsx');
    const data = [columns.map((c) => c.header), ...rows.map((r) => columns.map((c) => c.value(r) ?? ''))];
    const ws = XLSX.utils.aoa_to_sheet(data);
    columns.forEach((c, i) => {
      if (c.kind !== 'currency') return;
      for (let r = 1; r <= rows.length; r++) {
        const cellRef = ws[XLSX.utils.encode_cell({ r, c: i })];
        if (cellRef) cellRef.z = '"R$" #,##0.00';
      }
    });
    ws['!cols'] = columns.map((c) => ({ wch: Math.max(c.header.length + 2, 14) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
    XLSX.writeFile(wb, `${filename}.xlsx`);
  }

  async exportPdf<T>(opts: PdfOptions<T>): Promise<void> {
    const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
    const doc = new jsPDF({ orientation: opts.orientation ?? 'portrait', unit: 'pt', format: 'a4' });
    const company = this.auth.company();
    const width = doc.internal.pageSize.getWidth();
    const margin = 40;
    let y = margin;

    const logo = company?.logo_url ? await this.loadImage(company.logo_url) : null;
    let textX = margin;
    if (logo) {
      try {
        doc.addImage(logo.dataUrl, logo.format, margin, y - 6, 48, 48 * (logo.height / logo.width));
        textX = margin + 60;
      } catch { /* unsupported logo format: render without it */ }
    }
    doc.setFont('helvetica', 'bold').setFontSize(14).text(company?.name ?? 'JF Veículos', textX, y + 8);
    doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(100);
    if (company?.cnpj) doc.text(`CNPJ ${company.cnpj}`, textX, y + 22);
    doc.text(`Gerado em ${new Date().toLocaleString('pt-BR')}`, width - margin, y + 8, { align: 'right' });
    y += 56;

    doc.setTextColor(15).setFont('helvetica', 'bold').setFontSize(16).text(opts.title, margin, y);
    y += 16;
    if (opts.subtitle) {
      doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(100).text(opts.subtitle, margin, y);
      y += 14;
    }
    y += 8;

    for (const section of opts.sections ?? []) {
      autoTable(doc, {
        startY: y, margin: { left: margin, right: margin },
        head: [[section.title, '']], body: section.rows,
        theme: 'plain', headStyles: { fontStyle: 'bold', fillColor: [29, 78, 216], textColor: 255 },
        styles: { fontSize: 9 }, columnStyles: { 1: { halign: 'right' } },
      });
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12;
    }

    if (opts.summary?.length) {
      autoTable(doc, {
        startY: y, margin: { left: margin, right: margin }, body: opts.summary, theme: 'grid',
        styles: { fontSize: 9 }, columnStyles: { 0: { fontStyle: 'bold', fillColor: [241, 245, 249] }, 1: { halign: 'right' } },
      });
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12;
    }

    if (opts.rows.length) {
      autoTable(doc, {
        startY: y, margin: { left: margin, right: margin },
        head: [opts.columns.map((c) => c.header)],
        body: opts.rows.map((r) => opts.columns.map((c) => {
          const v = c.value(r);
          return c.kind === 'currency' && typeof v === 'number' ? formatCurrency(v) : String(v ?? '');
        })),
        headStyles: { fillColor: [29, 78, 216] }, styles: { fontSize: 8, cellPadding: 4 },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: Object.fromEntries(opts.columns.map((c, i) => [i, { halign: c.kind && c.kind !== 'text' ? 'right' : 'left' }])),
      });
    }

    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i).setFontSize(8).setTextColor(130);
      doc.text(`Página ${i} de ${pages}`, width - margin, doc.internal.pageSize.getHeight() - 20, { align: 'right' });
    }
    doc.save(`${opts.filename}.pdf`);
  }

  download(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private async loadImage(url: string): Promise<{ dataUrl: string; format: string; width: number; height: number } | null> {
    try {
      const blob = await (await fetch(url)).blob();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      const bmp = await createImageBitmap(blob);
      const format = blob.type.includes('png') ? 'PNG' : 'JPEG';
      return { dataUrl, format, width: bmp.width, height: bmp.height };
    } catch {
      return null;
    }
  }
}
