import{Ir as e,oi as t}from"./index-BLVxfpnS.js";function n(e){return String(e||``).replace(/&/g,`&amp;`).replace(/</g,`&lt;`).replace(/>/g,`&gt;`).replace(/"/g,`&quot;`)}function r(){let e=document.getElementById(`beliverPdfPrintFrame`);return e||(e=document.createElement(`iframe`),e.id=`beliverPdfPrintFrame`,e.style.cssText=`position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;pointer-events:none;`,document.body.appendChild(e)),e}function i({title:t,bodyHtml:i,extraStyles:a=``}){try{let o=Array.from(document.querySelectorAll(`link[rel="stylesheet"], style`)).filter(e=>e.textContent?.includes(`katex`)||e.href?.includes(`katex`)).map(e=>e.outerHTML).join(`
`),s=`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${n(t)}</title>
  ${o}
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
    ${a}
  </style>
</head>
<body>
  ${i}
</body>
</html>`;if(e({html:s,jobName:t||`BELIVER Document`}))return!0;let c=r(),l=c.contentWindow,u=l?.document||c.contentDocument;if(!u||!l)return!1;u.open(),u.write(s),u.close();let d=()=>{try{l.focus(),l.print()}catch{window.print()}},f=Array.from(u.querySelectorAll(`img`)),p=Promise.all(f.map(e=>e.complete?typeof e.decode==`function`?e.decode().catch(()=>{}):Promise.resolve():new Promise(t=>{e.addEventListener(`load`,()=>t(),{once:!0}),e.addEventListener(`error`,()=>t(),{once:!0})}))),m=u.fonts&&typeof u.fonts.ready?.then==`function`?u.fonts.ready.catch(()=>{}):Promise.resolve(),h=new Promise(e=>window.setTimeout(e,420));return Promise.race([Promise.all([p,m]),h]).then(()=>{requestAnimationFrame(d)}),!0}catch{return!1}}function a(e){let{note:r,subjectLabel:a,topicLabel:o,liveDomHtml:s,a4DataUrls:c=[]}=e,l=s||t(r.contentHtml),u=[a||`General Study Note`,o||``,`Stage: ${(r.reviewStage||`unread`).toUpperCase()}`,`Exported: ${new Date().toLocaleDateString()}`].filter(Boolean),d=c.length>0?`<div style="page-break-before: always;">
          <h2 style="border-bottom: 1.5px solid #cbd5e1; padding-bottom: 4px; margin-bottom: 12px;">Attached A4 Drafting Sheets (${c.length})</h2>
          ${c.map((e,t)=>`<div class="a4-print-page"><div style="font-size:8.5pt;font-weight:700;color:#64748b;margin-bottom:6px;text-align:left;">A4 Page ${t+1} of ${c.length}</div><img src="${e}" alt="A4 Sheet ${t+1}" /></div>`).join(``)}
        </div>`:``;return i({title:r.title||`Study Note`,bodyHtml:`
      <header class="pdf-header">
        <div>
          <h1 class="pdf-title">${n(r.title||`Untitled Note`)}</h1>
          <div class="pdf-meta">${n(u.join(` • `))}</div>
        </div>
        <div class="pdf-brand">BELIVER Study Engine</div>
      </header>
      <main>${l||`<p><em>Empty study note</em></p>`}</main>
      ${d}
    `})}function o(e){let{title:t,pageDataUrls:r}=e;if(r.length===0)return!1;let a=r.map((e,i)=>`
      <div class="a4-print-page">
        <div style="display:flex;justify-content:space-between;font-size:8.5pt;font-weight:700;color:#475569;margin-bottom:6px;">
          <span>${n(t)}</span>
          <span>Page ${i+1} / ${r.length}</span>
        </div>
        <img src="${e}" alt="A4 Page ${i+1}" />
      </div>`).join(``);return i({title:`${t} — A4 Sheets`,bodyHtml:a,extraStyles:`@page { margin: 0.8cm; size: A4 portrait; } body { padding: 0; }`})}function s(e){let{paper:t,subjectName:r,targetExam:a,evaluation:o}=e,s=t.sectionA.length?`<h2>Section A: Objective &amp; Case Scenario MCQs</h2>`+t.sectionA.map((e,t)=>`
          <div class="card-item">
            ${e.caseScenario?`<div style="font-size:9pt;background:#f1f5f9;padding:7px;border-radius:6px;margin-bottom:6px;">${n(e.caseScenario)}</div>`:``}
            <div style="font-weight:700;margin-bottom:5px;">Q${t+1}. ${n(e.question)} <span style="color:#4f46e5;">[${e.marks}M]</span></div>
            <ol type="A">${(e.options||[]).map(e=>`<li>${n(e)}</li>`).join(``)}</ol>
            <div style="font-size:9pt;color:#065f46;margin-top:4px;"><strong>Key:</strong> ${n(e.correctAnswer)} — ${n(e.explanation)}</div>
          </div>`).join(``):``,c=t.sectionB.length?`<h2>Section B: Descriptive Problems &amp; Suggested Answers</h2>`+t.sectionB.map(e=>`
          <div class="card-item">
            <div style="display:flex;justify-content:space-between;font-weight:700;margin-bottom:5px;">
              <span>${n(e.qNumber)}. ${n(e.question)}</span>
              <span style="color:#047857;">[${e.marks} Marks]</span>
            </div>
            <div style="font-size:9.5pt;background:#ffffff;border:1px solid #e2e8f0;padding:8px;border-radius:6px;">
              <strong>Suggested Solution:</strong> ${n(e.suggestedSolution)}
            </div>
          </div>`).join(``):``,l=o?`<div style="page-break-before:always;">
        <h2>Certified Examiner Evaluation Report</h2>
        <p>${n(o.overallFeedback)}</p>
        ${o.evaluations.map(e=>`
            <div class="card-item">
              <div style="display:flex;justify-content:space-between;font-weight:700;">
                <span>${n(e.qNumber)}</span>
                <span>${e.marksAwarded} / ${e.maxMarks} Marks</span>
              </div>
              <p style="margin-top:4px;"><strong>Remarks:</strong> ${n(e.examinerRemarks)}</p>
            </div>`).join(``)}
      </div>`:``;return i({title:t.title,bodyHtml:`
      <header class="pdf-header">
        <div>
          <h1 class="pdf-title">${n(t.title)}</h1>
          <div class="pdf-meta">${n(r)} • ${n(a)}</div>
        </div>
        <div class="pdf-brand">Exam Studio Pro</div>
      </header>
      ${s}
      ${c}
      ${l}
    `})}function c(e){let{subjects:t,topics:r,targetExam:a}=e,o=t.map(e=>{let t=r.filter(t=>t.subjectId===e.id),i=t.map((e,t)=>`
          <tr>
            <td>${t+1}</td>
            <td><strong>${n(e.chapter)}</strong></td>
            <td>${e.hours}h</td>
            <td>${n(e.assignedDate||`Unscheduled`)}</td>
            <td>${e.completed?`Done (R${e.revisionLevel})`:`Pending`}</td>
            <td>${n(e.lastConfidence?e.lastConfidence.toUpperCase():`Cat ${e.weightage}`)}</td>
          </tr>`).join(``);return`
        <h2>${n(e.code)} — ${n(e.name)} (${t.filter(e=>e.completed).length}/${t.length} Done)</h2>
        <table>
          <thead><tr><th>#</th><th>Chapter / Topic</th><th>Est.</th><th>Assigned Date</th><th>Status</th><th>Confidence</th></tr></thead>
          <tbody>${i||`<tr><td colspan="6">No topics added yet.</td></tr>`}</tbody>
        </table>`}).join(``);return i({title:`${a} Syllabus Roadmap`,bodyHtml:`
      <header class="pdf-header">
        <div>
          <h1 class="pdf-title">${n(a)} — Syllabus &amp; Revision Roadmap</h1>
          <div class="pdf-meta">${t.length} Subjects • ${r.length} Topics • Exported ${new Date().toLocaleDateString()}</div>
        </div>
        <div class="pdf-brand">BELIVER Syllabus Matrix</div>
      </header>
      ${o}
    `})}export{c as i,s as n,a as r,o as t};