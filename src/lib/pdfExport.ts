import type {
  A4Page,
  ExamEvaluationResult,
  ExamPaperSpec,
  FlashcardDeck,
  McqDeck,
  StudyNote,
  Subject,
  SyllabusTopic,
} from '../types/study';
import { printHtmlNativeIfAvailable } from './androidBridge';
import { sanitizeNoteHtml } from './renderRichText';

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getOrCreatePrintFrame(): HTMLIFrameElement {
  let frame = document.getElementById('beliverPdfPrintFrame') as HTMLIFrameElement | null;
  if (!frame) {
    frame = document.createElement('iframe');
    frame.id = 'beliverPdfPrintFrame';
    frame.style.cssText =
      'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;pointer-events:none;';
    document.body.appendChild(frame);
  }
  return frame;
}

function printHtmlDocument({
  title,
  bodyHtml,
  extraStyles = '',
}: {
  title: string;
  bodyHtml: string;
  extraStyles?: string;
}): boolean {
  try {
    const katexStyles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
      .filter((el) => el.textContent?.includes('katex') || (el as HTMLLinkElement).href?.includes('katex'))
      .map((el) => el.outerHTML)
      .join('\n');

    const fullHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)}</title>
  ${katexStyles}
  <style>
    @page { margin: 1.3cm; size: A4 portrait; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body {
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      color: #0f172a;
      background: #ffffff;
      margin: 0;
      padding: 0.4cm;
      line-height: 1.58;
      font-size: 10.5pt;
    }
    .pdf-header {
      border-bottom: 2.5px solid #4f46e5;
      padding-bottom: 10px;
      margin-bottom: 18px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 12px;
    }
    .pdf-title { font-size: 18pt; font-weight: 800; color: #0f172a; margin: 0 0 3px; }
    .pdf-meta { font-size: 8.5pt; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.04em; }
    .pdf-brand { font-size: 8pt; font-weight: 800; color: #4f46e5; text-transform: uppercase; letter-spacing: 0.08em; }
    h1 { font-size: 15pt; margin: 14px 0 6px; color: #0f172a; }
    h2 { font-size: 12.5pt; margin: 12px 0 5px; color: #1e293b; }
    h3 { font-size: 11pt; margin: 10px 0 4px; color: #334155; }
    p { margin: 0 0 8px; }
    ul, ol { margin: 0 0 8px 20px; padding: 0; }
    table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 9.5pt; page-break-inside: avoid; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #f1f5f9; font-weight: 700; }
    blockquote { border-left: 3.5px solid #6366f1; background: #f8fafc; margin: 10px 0; padding: 8px 12px; border-radius: 6px; }
    pre { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; font-size: 9pt; overflow-wrap: anywhere; }
    hr { border: 0; border-top: 2px solid #0f172a; margin: 14px 0; }
    img { max-width: 100%; height: auto; border-radius: 6px; page-break-inside: avoid; }
    .callout-block { border: 1px solid #cbd5e1; border-left: 4px solid #4f46e5; background: #f8fafc; padding: 8px 12px; border-radius: 6px; margin: 10px 0; page-break-inside: avoid; }
    .callout-block[data-block-accent="emerald"], .callout-formula { border-left-color: #10b981; background: #ecfdf5; }
    .callout-block[data-block-accent="rose"], .callout-trap { border-left-color: #f43f5e; background: #fff1f2; }
    .callout-block[data-block-accent="amber"], .callout-highyield { border-left-color: #f59e0b; background: #fffbeb; }
    .callout-block[data-block-accent="purple"], .callout-cite { border-left-color: #8b5cf6; background: #f5f3ff; }
    .mermaid-wrap, .mermaid { display: flex; justify-content: center; margin: 12px 0; page-break-inside: avoid; }
    .mermaid-wrap svg, .mermaid svg { max-width: 100% !important; height: auto !important; }
    details { border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 12px; margin: 10px 0; background: #f8fafc; page-break-inside: avoid; }
    details summary { font-weight: 700; margin-bottom: 4px; }
    .card-item { border: 1px solid #cbd5e1; border-radius: 10px; padding: 12px; margin-bottom: 12px; background: #f8fafc; page-break-inside: avoid; }
    .a4-print-page { page-break-after: always; text-align: center; padding: 4px 0; }
    .a4-print-page:last-child { page-break-after: auto; }
    .a4-print-page img { width: 100%; max-height: 25.5cm; object-fit: contain; border: 1px solid #cbd5e1; }
    ${extraStyles}
  </style>
</head>
<body>
  ${bodyHtml}
</body>
</html>`;

    if (printHtmlNativeIfAvailable({ html: fullHtml, jobName: title || 'BELIVER Document' })) {
      return true;
    }

    const frame = getOrCreatePrintFrame();
    const win = frame.contentWindow;
    const doc = win?.document || frame.contentDocument;
    if (!doc || !win) return false;

    doc.open();
    doc.write(fullHtml);
    doc.close();

    const triggerPrint = () => {
      try {
        win.focus();
        win.print();
      } catch {
        window.print();
      }
    };

    const imgs = Array.from(doc.querySelectorAll('img'));
    const waitImgs = Promise.all(
      imgs.map((img) =>
        img.complete
          ? typeof img.decode === 'function'
            ? img.decode().catch(() => {})
            : Promise.resolve()
          : new Promise<void>((resolve) => {
              img.addEventListener('load', () => resolve(), { once: true });
              img.addEventListener('error', () => resolve(), { once: true });
            })
      )
    );
    const waitFonts =
      doc.fonts && typeof doc.fonts.ready?.then === 'function'
        ? doc.fonts.ready.catch(() => {})
        : Promise.resolve();
    const safetyCap = new Promise<void>((resolve) => window.setTimeout(resolve, 420));

    Promise.race([Promise.all([waitImgs, waitFonts]), safetyCap]).then(() => {
      requestAnimationFrame(triggerPrint);
    });
    return true;
  } catch {
    return false;
  }
}

export function exportNoteToPdf(params: {
  note: StudyNote;
  subjectLabel?: string;
  topicLabel?: string;
  liveDomHtml?: string;
  a4DataUrls?: string[];
}): boolean {
  const { note, subjectLabel, topicLabel, liveDomHtml, a4DataUrls = [] } = params;
  // Preserve already-rendered SVG diagrams & KaTeX DOM while keeping raw note safe
  const bodyContent = liveDomHtml ? liveDomHtml : sanitizeNoteHtml(note.contentHtml);
  const metaParts = [
    subjectLabel || 'General Study Note',
    topicLabel || '',
    `Stage: ${(note.reviewStage || 'unread').toUpperCase()}`,
    `Exported: ${new Date().toLocaleDateString()}`,
  ].filter(Boolean);

  const a4Appendix =
    a4DataUrls.length > 0
      ? `<div style="page-break-before: always;">
          <h2 style="border-bottom: 1.5px solid #cbd5e1; padding-bottom: 4px; margin-bottom: 12px;">Attached A4 Drafting Sheets (${a4DataUrls.length})</h2>
          ${a4DataUrls
            .map(
              (url, idx) =>
                `<div class="a4-print-page"><div style="font-size:8.5pt;font-weight:700;color:#64748b;margin-bottom:6px;text-align:left;">A4 Page ${idx + 1} of ${a4DataUrls.length}</div><img src="${url}" alt="A4 Sheet ${idx + 1}" /></div>`
            )
            .join('')}
        </div>`
      : '';

  return printHtmlDocument({
    title: note.title || 'Study Note',
    bodyHtml: `
      <header class="pdf-header">
        <div>
          <h1 class="pdf-title">${escapeHtml(note.title || 'Untitled Note')}</h1>
          <div class="pdf-meta">${escapeHtml(metaParts.join(' • '))}</div>
        </div>
        <div class="pdf-brand">BELIVER Study Engine</div>
      </header>
      <main>${bodyContent || '<p><em>Empty study note</em></p>'}</main>
      ${a4Appendix}
    `,
  });
}

export function exportA4PagesToPdf(params: {
  title: string;
  pages: A4Page[];
  pageDataUrls: string[];
}): boolean {
  const { title, pageDataUrls } = params;
  if (pageDataUrls.length === 0) return false;
  const pagesHtml = pageDataUrls
    .map(
      (url, idx) => `
      <div class="a4-print-page">
        <div style="display:flex;justify-content:space-between;font-size:8.5pt;font-weight:700;color:#475569;margin-bottom:6px;">
          <span>${escapeHtml(title)}</span>
          <span>Page ${idx + 1} / ${pageDataUrls.length}</span>
        </div>
        <img src="${url}" alt="A4 Page ${idx + 1}" />
      </div>`
    )
    .join('');

  return printHtmlDocument({
    title: `${title} — A4 Sheets`,
    bodyHtml: pagesHtml,
    extraStyles: `@page { margin: 0.8cm; size: A4 portrait; } body { padding: 0; }`,
  });
}

export function exportFlashcardDeckToPdf(params: {
  deck: FlashcardDeck;
  subjectName?: string;
  topicName?: string;
}): boolean {
  const { deck, subjectName, topicName } = params;
  const cardsHtml = deck.cards
    .map(
      (card, idx) => `
      <div class="card-item">
        <div style="font-size:8.5pt;font-weight:800;color:#4f46e5;text-transform:uppercase;margin-bottom:4px;">
          Card ${idx + 1}${card.keyConceptTag ? ` • ${escapeHtml(card.keyConceptTag)}` : ''}
        </div>
        <div style="font-size:10.5pt;font-weight:700;margin-bottom:6px;">Q: ${escapeHtml(card.question)}</div>
        <div style="font-size:10pt;color:#334155;border-top:1px solid #cbd5e1;padding-top:6px;">A: ${escapeHtml(card.answer)}</div>
        ${
          card.examTip
            ? `<div style="margin-top:6px;font-size:9pt;color:#b45309;background:#fffbeb;padding:5px 8px;border-radius:6px;"><strong>Exam Tip:</strong> ${escapeHtml(card.examTip)}</div>`
            : ''
        }
      </div>`
    )
    .join('');

  return printHtmlDocument({
    title: `${deck.title} — Flashcards`,
    bodyHtml: `
      <header class="pdf-header">
        <div>
          <h1 class="pdf-title">${escapeHtml(deck.title)}</h1>
          <div class="pdf-meta">${escapeHtml([subjectName || 'General', topicName || '', `${deck.cards.length} Cards`].filter(Boolean).join(' • '))}</div>
        </div>
        <div class="pdf-brand">Active Recall Deck</div>
      </header>
      ${cardsHtml}
    `,
  });
}

export function exportMcqDeckToPdf(params: {
  deck: McqDeck;
  subjectName?: string;
  topicName?: string;
}): boolean {
  const { deck, subjectName, topicName } = params;
  const itemsHtml = deck.questions
    .map((q, idx) => {
      const opts = (q.options || [])
        .map((opt) => {
          const isCorrect = opt.trim().toLowerCase() === (q.correctAnswer || '').trim().toLowerCase();
          return `<div style="padding:5px 9px;border-radius:6px;margin-bottom:4px;border:1px solid ${
            isCorrect ? '#10b981' : '#cbd5e1'
          };background:${isCorrect ? '#ecfdf5' : '#ffffff'};font-weight:${isCorrect ? '700' : '500'};color:${
            isCorrect ? '#065f46' : '#1e293b'
          };">${isCorrect ? '✓ ' : ''}${escapeHtml(opt)}</div>`;
        })
        .join('');
      return `
      <div class="card-item">
        <div style="font-size:8.5pt;font-weight:800;color:#d97706;text-transform:uppercase;margin-bottom:4px;">Question ${idx + 1}</div>
        ${
          q.caseScenario
            ? `<div style="font-size:9.5pt;background:#fef3c7;border:1px solid #fcd34d;color:#78350f;padding:8px;border-radius:6px;margin-bottom:6px;"><strong>Case Scenario:</strong> ${escapeHtml(q.caseScenario)}</div>`
            : ''
        }
        <div style="font-size:10.5pt;font-weight:700;margin-bottom:6px;">${escapeHtml(q.question)}</div>
        <div>${opts}</div>
        <div style="font-size:9.5pt;background:#d1fae5;border:1px solid #6ee7b7;color:#065f46;padding:7px 9px;border-radius:6px;margin-top:6px;">
          <strong>Answer:</strong> ${escapeHtml(q.correctAnswer)}
          ${q.explanation ? `<div style="margin-top:3px;">${escapeHtml(q.explanation)}</div>` : ''}
        </div>
      </div>`;
    })
    .join('');

  return printHtmlDocument({
    title: `${deck.title} — MCQs & Case Studies`,
    bodyHtml: `
      <header class="pdf-header">
        <div>
          <h1 class="pdf-title">${escapeHtml(deck.title)}</h1>
          <div class="pdf-meta">${escapeHtml([subjectName || 'General', topicName || '', `${deck.questions.length} Questions`].filter(Boolean).join(' • '))}</div>
        </div>
        <div class="pdf-brand">MCQ &amp; Case Study Bank</div>
      </header>
      ${itemsHtml}
    `,
  });
}

export function exportExamPaperToPdf(params: {
  paper: ExamPaperSpec;
  subjectName: string;
  targetExam: string;
  evaluation?: ExamEvaluationResult | null;
}): boolean {
  const { paper, subjectName, targetExam, evaluation } = params;
  const secAHtml = paper.sectionA.length
    ? `<h2>Section A: Objective &amp; Case Scenario MCQs</h2>` +
      paper.sectionA
        .map(
          (q, idx) => `
          <div class="card-item">
            ${q.caseScenario ? `<div style="font-size:9pt;background:#f1f5f9;padding:7px;border-radius:6px;margin-bottom:6px;">${escapeHtml(q.caseScenario)}</div>` : ''}
            <div style="font-weight:700;margin-bottom:5px;">Q${idx + 1}. ${escapeHtml(q.question)} <span style="color:#4f46e5;">[${q.marks}M]</span></div>
            <ol type="A">${(q.options || []).map((o) => `<li>${escapeHtml(o)}</li>`).join('')}</ol>
            <div style="font-size:9pt;color:#065f46;margin-top:4px;"><strong>Key:</strong> ${escapeHtml(q.correctAnswer)} — ${escapeHtml(q.explanation)}</div>
          </div>`
        )
        .join('')
    : '';

  const secBHtml = paper.sectionB.length
    ? `<h2>Section B: Descriptive Problems &amp; Suggested Answers</h2>` +
      paper.sectionB
        .map(
          (q) => `
          <div class="card-item">
            <div style="display:flex;justify-content:space-between;font-weight:700;margin-bottom:5px;">
              <span>${escapeHtml(q.qNumber)}. ${escapeHtml(q.question)}</span>
              <span style="color:#047857;">[${q.marks} Marks]</span>
            </div>
            <div style="font-size:9.5pt;background:#ffffff;border:1px solid #e2e8f0;padding:8px;border-radius:6px;">
              <strong>Suggested Solution:</strong> ${escapeHtml(q.suggestedSolution)}
            </div>
          </div>`
        )
        .join('')
    : '';

  const evalHtml = evaluation
    ? `<div style="page-break-before:always;">
        <h2>Certified Examiner Evaluation Report</h2>
        <p>${escapeHtml(evaluation.overallFeedback)}</p>
        ${evaluation.evaluations
          .map(
            (ev) => `
            <div class="card-item">
              <div style="display:flex;justify-content:space-between;font-weight:700;">
                <span>${escapeHtml(ev.qNumber)}</span>
                <span>${ev.marksAwarded} / ${ev.maxMarks} Marks</span>
              </div>
              <p style="margin-top:4px;"><strong>Remarks:</strong> ${escapeHtml(ev.examinerRemarks)}</p>
            </div>`
          )
          .join('')}
      </div>`
    : '';

  return printHtmlDocument({
    title: paper.title,
    bodyHtml: `
      <header class="pdf-header">
        <div>
          <h1 class="pdf-title">${escapeHtml(paper.title)}</h1>
          <div class="pdf-meta">${escapeHtml(subjectName)} • ${escapeHtml(targetExam)}</div>
        </div>
        <div class="pdf-brand">Exam Studio Pro</div>
      </header>
      ${secAHtml}
      ${secBHtml}
      ${evalHtml}
    `,
  });
}

export function exportSyllabusRoadmapToPdf(params: {
  subjects: Subject[];
  topics: SyllabusTopic[];
  targetExam: string;
}): boolean {
  const { subjects, topics, targetExam } = params;
  const sections = subjects
    .map((sub) => {
      const subTopics = topics.filter((t) => t.subjectId === sub.id);
      const rows = subTopics
        .map(
          (t, i) => `
          <tr>
            <td>${i + 1}</td>
            <td><strong>${escapeHtml(t.chapter)}</strong></td>
            <td>${t.hours}h</td>
            <td>${escapeHtml(t.assignedDate || 'Unscheduled')}</td>
            <td>${t.completed ? `Done (R${t.revisionLevel})` : 'Pending'}</td>
            <td>${escapeHtml(t.lastConfidence ? t.lastConfidence.toUpperCase() : `Cat ${t.weightage}`)}</td>
          </tr>`
        )
        .join('');
      return `
        <h2>${escapeHtml(sub.code)} — ${escapeHtml(sub.name)} (${subTopics.filter((t) => t.completed).length}/${subTopics.length} Done)</h2>
        <table>
          <thead><tr><th>#</th><th>Chapter / Topic</th><th>Est.</th><th>Assigned Date</th><th>Status</th><th>Confidence</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="6">No topics added yet.</td></tr>'}</tbody>
        </table>`;
    })
    .join('');

  return printHtmlDocument({
    title: `${targetExam} Syllabus Roadmap`,
    bodyHtml: `
      <header class="pdf-header">
        <div>
          <h1 class="pdf-title">${escapeHtml(targetExam)} — Syllabus &amp; Revision Roadmap</h1>
          <div class="pdf-meta">${subjects.length} Subjects • ${topics.length} Topics • Exported ${new Date().toLocaleDateString()}</div>
        </div>
        <div class="pdf-brand">BELIVER Syllabus Matrix</div>
      </header>
      ${sections}
    `,
  });
}
