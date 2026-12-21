// Download one authorised, versioned venue statement as an in-memory PDF.
import { z } from 'zod';
import { rupeesFromPaise } from '@/lib/money';
import { getAmenityVenueStatementDocument } from '@/modules/amenity/server/programmes';
import {
  expensePdfWriter,
  line,
  paragraph,
  section,
} from '@/modules/expense/server/pdf-writer';
import { runDownloadRoute } from '../../../../../core/files/download';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ statementId: string }> },
) {
  return runDownloadRoute(request, '/api/amenity/venue-statement', async () => {
    const { statementId } = await params;
    const statement = await getAmenityVenueStatementDocument({
      statementId: z.uuid().parse(statementId),
    });
    const { document, writer } = await expensePdfWriter(
      `Venue statement ${statement.period_month} v${statement.version}`,
      'Homeish venue statement',
    );
    section(writer, `Statement v${statement.version}`);
    line(writer, 'Agreement', statement.agreement_title);
    line(writer, 'Organiser', statement.organiser_name);
    line(writer, 'Period', statement.period_month);
    line(writer, 'Issued', statement.issued_at.slice(0, 10));
    line(writer, 'Due', statement.due_date);
    section(writer, 'Lines');
    for (const item of statement.lines) {
      line(
        writer,
        item.description,
        `Rs. ${rupeesFromPaise(Number(item.amount_paise))}`,
      );
      paragraph(
        writer,
        `${item.basis} - rate Rs. ${rupeesFromPaise(Number(item.rate_paise))}`,
      );
    }
    section(writer, 'Totals');
    line(
      writer,
      'Subtotal',
      `Rs. ${rupeesFromPaise(Number(statement.subtotal_paise))}`,
    );
    line(
      writer,
      'Equipment',
      `Rs. ${rupeesFromPaise(Number(statement.equipment_paise))}`,
    );
    line(
      writer,
      'Credits',
      `Rs. ${rupeesFromPaise(Number(statement.credit_paise))}`,
    );
    line(
      writer,
      'Amount due',
      `Rs. ${rupeesFromPaise(Number(statement.amount_due_paise))}`,
      { bold: true, size: 11 },
    );
    line(
      writer,
      'Verified paid',
      `Rs. ${rupeesFromPaise(Number(statement.paid_paise))}`,
    );
    line(
      writer,
      'Disputed',
      `Rs. ${rupeesFromPaise(Number(statement.dispute_paise))}`,
    );
    paragraph(
      writer,
      'This statement covers venue use only. Trainer or organiser income and deposits remain separate.',
    );
    return {
      body: await document.save(),
      contentType: 'application/pdf',
      fileName: `homeish-venue-${statement.period_month}-v${statement.version}.pdf`,
    };
  });
}
