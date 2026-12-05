import { Injectable, inject } from '@angular/core';
import { PAYMENT_LABELS } from '../../core/models/labels';
import { Customer, Negotiation, TradeIn, Vehicle } from '../../core/models/models';
import { AuthService } from '../../core/services/auth.service';
import { formatCurrency, formatDate, formatNumber } from '../../core/utils/format';
import { splitInstallments } from '../../core/utils/calc';

export interface ContractData {
  negotiation: Negotiation;
  customer: Customer;
  vehicle: Vehicle;
  tradeIns: TradeIn[];
}

/** Generates a purchase-and-sale contract PDF. Template text should be reviewed by legal counsel before use. */
@Injectable({ providedIn: 'root' })
export class ContractService {
  private readonly auth = inject(AuthService);

  async generate(d: ContractData): Promise<void> {
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const company = this.auth.company();
    const margin = 50;
    const width = doc.internal.pageSize.getWidth() - margin * 2;
    let y = margin;

    const ensure = (h: number) => {
      if (y + h > doc.internal.pageSize.getHeight() - margin) {
        doc.addPage();
        y = margin;
      }
    };
    const heading = (text: string) => {
      ensure(30);
      y += 8;
      doc.setFont('helvetica', 'bold').setFontSize(11).text(text, margin, y);
      y += 16;
    };
    const paragraph = (text: string) => {
      doc.setFont('helvetica', 'normal').setFontSize(10);
      for (const line of doc.splitTextToSize(text, width) as string[]) {
        ensure(14);
        doc.text(line, margin, y);
        y += 14;
      }
      y += 4;
    };

    const n = d.negotiation;
    const tradeTotal = d.tradeIns.reduce((s, t) => s + t.assigned_value, 0);
    const cash = n.sale_price - tradeTotal;
    const down = Math.min(n.down_payment, Math.max(cash, 0));
    const rest = Math.max(cash - down, 0);
    const parts = splitInstallments(rest, n.installments);

    doc.setFont('helvetica', 'bold').setFontSize(14).text('CONTRATO DE COMPRA E VENDA DE VEÍCULO', doc.internal.pageSize.getWidth() / 2, y, { align: 'center' });
    y += 18;
    doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(100).text(`Negociação nº ${n.number}`, doc.internal.pageSize.getWidth() / 2, y, { align: 'center' });
    doc.setTextColor(0);
    y += 12;

    heading('VENDEDOR');
    paragraph(`${company?.legal_name || company?.name}, CNPJ ${company?.cnpj || 'não informado'}, estabelecida em ${[company?.address, company?.city, company?.state].filter(Boolean).join(', ') || 'endereço não informado'}.`);

    heading('COMPRADOR');
    const c = d.customer;
    const address = [c.street, c.street_number, c.district, c.city, c.state, c.zip_code].filter(Boolean).join(', ');
    paragraph(`${c.name}, ${c.person_type === 'company' ? 'CNPJ' : 'CPF'} ${c.document || 'não informado'}, ${address ? `residente/sediado em ${address}` : 'endereço não informado'}${c.phone ? `, telefone ${c.phone}` : ''}.`);

    heading('CLÁUSULA 1ª – DO OBJETO');
    const v = d.vehicle;
    paragraph(`O presente contrato tem por objeto o veículo ${v.brand} ${v.model} ${v.version ?? ''}, ano ${v.year_manufacture ?? '—'}/${v.year_model ?? '—'}, cor ${v.color ?? '—'}, placa ${v.plate ?? '—'}, chassi ${v.chassis ?? '—'}, RENAVAM ${v.renavam ?? '—'}, com ${formatNumber(v.mileage)} km.`);

    heading('CLÁUSULA 2ª – DO PREÇO E DA FORMA DE PAGAMENTO');
    paragraph(`O preço total ajustado é de ${formatCurrency(n.sale_price)}, pago por ${PAYMENT_LABELS[n.payment_method]}.`);
    if (d.tradeIns.length) {
      const list = d.tradeIns.map((t) => `${t.vehicle?.brand} ${t.vehicle?.model} (${t.vehicle?.plate ?? 's/ placa'}) avaliado em ${formatCurrency(t.assigned_value)}`).join('; ');
      paragraph(`O COMPRADOR entrega, como parte do pagamento, o(s) veículo(s): ${list}, totalizando ${formatCurrency(tradeTotal)}.`);
      paragraph(cash > 0
        ? `A diferença de ${formatCurrency(cash)} será paga pelo COMPRADOR ao VENDEDOR.`
        : cash < 0 ? `A diferença de ${formatCurrency(-cash)} será restituída pelo VENDEDOR ao COMPRADOR.` : 'Não há diferença a ser paga entre as partes.');
    }
    if (rest > 0 || down > 0) {
      paragraph(`${down > 0 ? `Entrada de ${formatCurrency(down)}. ` : ''}${rest > 0 ? `Saldo de ${formatCurrency(rest)} em ${parts.length} parcela(s) mensal(is) de ${formatCurrency(parts[0])}, com primeiro vencimento em ${formatDate(n.first_due_date) === '—' ? 'data a combinar' : formatDate(n.first_due_date)}.` : ''}`);
    }

    heading('CLÁUSULA 3ª – DO ESTADO DO VEÍCULO');
    paragraph('O COMPRADOR declara ter vistoriado o veículo, aceitando-o no estado em que se encontra, inclusive quanto às avarias e condições registradas pelo VENDEDOR no ato da venda.');

    heading('CLÁUSULA 4ª – DA TRANSFERÊNCIA E DOS DÉBITOS');
    paragraph('A transferência de propriedade deverá ser providenciada pelo COMPRADOR no prazo legal, a contar da data da entrega. Débitos de multas, IPVA e licenciamento anteriores à entrega são de responsabilidade do VENDEDOR; os posteriores, do COMPRADOR.');

    heading('CLÁUSULA 5ª – DO FORO');
    paragraph(`As partes elegem o foro da comarca de ${company?.city || 'domicílio do VENDEDOR'} para dirimir quaisquer dúvidas oriundas deste contrato.`);

    ensure(110);
    y += 16;
    paragraph(`${company?.city || 'Local'}, ${new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}.`);
    y += 34;
    doc.line(margin, y, margin + 220, y);
    doc.line(margin + width - 220, y, margin + width, y);
    y += 14;
    doc.setFontSize(9);
    doc.text(`VENDEDOR – ${company?.name ?? ''}`, margin, y);
    doc.text(`COMPRADOR – ${c.name}`, margin + width - 220, y);

    doc.save(`contrato-${n.number}-${(v.plate ?? v.model).replace(/\W+/g, '')}.pdf`);
  }
}
