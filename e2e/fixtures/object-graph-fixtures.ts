function assemblePdf(objects: Buffer[]): Buffer {
  const chunks: Buffer[] = [Buffer.from('%PDF-1.7\n', 'ascii')];
  const offsets = [0];
  let offset = chunks[0].length;

  objects.forEach((body, index) => {
    offsets.push(offset);
    const object = Buffer.concat([
      Buffer.from(`${index + 1} 0 obj\n`, 'ascii'),
      body,
      Buffer.from('\nendobj\n', 'ascii')
    ]);
    chunks.push(object);
    offset += object.length;
  });

  const xrefOffset = offset;
  const xref =
    [
      `xref\n0 ${objects.length + 1}`,
      '0000000000 65535 f ',
      ...offsets.slice(1).map((value) => `${String(value).padStart(10, '0')} 00000 n `)
    ].join('\n') + '\n';
  chunks.push(
    Buffer.from(
      xref +
        `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
      'ascii'
    )
  );
  return Buffer.concat(chunks);
}

function textPageObjects(parentObject: number): Buffer[] {
  const content = Buffer.from(
    'BT /F1 18 Tf 72 720 Td (OBJECT GRAPH STRESS FIXTURE) Tj ET',
    'ascii'
  );
  return [
    Buffer.from(
      `<< /Type /Page /Parent ${parentObject} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${parentObject + 2} 0 R >> >> /Contents ${parentObject + 3} 0 R >>`,
      'ascii'
    ),
    Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', 'ascii'),
    Buffer.concat([
      Buffer.from(`<< /Length ${content.length} >>\nstream\n`, 'ascii'),
      content,
      Buffer.from('\nendstream', 'ascii')
    ])
  ];
}

/** A valid small-page PDF with a large cross-reference/object table. */
export function createOversizedObjectGraphPdf(objectCount = 1200): Buffer {
  const objects = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>', 'ascii'),
    Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>', 'ascii'),
    ...textPageObjects(2)
  ];

  for (let index = 0; index < objectCount; index += 1) {
    objects.push(
      Buffer.from(
        `<< /Type /RegressionPayload /Index ${index} /Values [${index} ${index + 1} ${index + 2} ${index + 3}] >>`,
        'ascii'
      )
    );
  }

  return assemblePdf(objects);
}

/** A valid page tree whose Pages nodes form a deliberately deep indirect-reference chain. */
export function createDeepPageTreePdf(depth = 64): Buffer {
  const pageTreeObjects = Array.from({ length: depth }, (_, index) => {
    const objectNumber = index + 2;
    const childObject = objectNumber + 1;
    const parent = index === 0 ? '' : `/Parent ${objectNumber - 1} 0 R `;
    return Buffer.from(
      `<< /Type /Pages ${parent}/Kids [${childObject} 0 R] /Count 1 >>`,
      'ascii'
    );
  });
  const lastPageTreeObject = depth + 1;
  const objects = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>', 'ascii'),
    ...pageTreeObjects,
    ...textPageObjects(lastPageTreeObject)
  ];
  return assemblePdf(objects);
}
