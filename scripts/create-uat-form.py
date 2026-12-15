"""Build the blank Gacha Debt UAT PDF and editable DOCX.
Requires: reportlab, python-docx. Outputs only documents; no game changes.
"""
from pathlib import Path
from xml.sax.saxutils import escape
from reportlab.pdfgen import canvas
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.platypus import Paragraph
from reportlab.lib.styles import ParagraphStyle
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'docs' / 'uat'
OUT.mkdir(parents=True, exist_ok=True)
NAME = 'Gacha-Debt-UAT-Form'
URL = 'https://gachadebtgame.vercel.app'
CASES = [
 ('UAT-01', 'Account access & guest linking', 'Enter as a guest; register or sign in by email. Invalid credentials show a clear error. Linking a guest preserves its existing roster, balances and campaign progress. Google sign-in stays disabled when not configured.'),
 ('UAT-02', 'First-run tutorial', 'A newly created save opens the 1-1 briefing and opening story. Field notes explain targeting and commands, and hide during attacks or inspection. Skip works. After a saved first clear, the next-steps guide appears. Returning saves are not forced through it.'),
 ('UAT-03', 'Campaign & story choices', 'Open an available stage; advance dialogue and select a story choice. The choice is remembered after reload and affects the relevant dialogue. Locked stages remain inaccessible; a saved clear unlocks the next stage. Archives open available scenes.'),
 ('UAT-04', 'Turn-based battle controls', 'Select an enemy and inspect a command before activating it. Attack, Skill, Guard and Ultimate follow their descriptions and energy requirements. Initiative, auto-battle and pause/resume behave consistently. Navigation and squad changes stay locked in battle.'),
 ('UAT-05', 'Attack feedback & readability', 'Damage numbers and HP update at weapon or projectile contact without a per-turn network wait. Attack and enemy-response animations remain readable. Targets, active character, HP and energy are clear; descriptions do not cover the action.'),
 ('UAT-06', 'Battle recovery & saved results', 'Refresh an active fight on the same browser/account: its device-local moves are recovered. Finish the after-battle story to confirm rewards. If saving fails, retry safely without duplicate rewards. Another device loads only server-saved progress.'),
 ('UAT-07', 'Stage rewards & energy', 'The first saved 1-1 clear grants 200 gems and 2,900 credits. Other stages grant their displayed rewards. Replays do not repeat first-clear gems. Starting a battle deducts the stated energy; retreat does not refund it. Energy regeneration is consistent.'),
 ('UAT-08', 'Recruitment & free UR', 'Single and ten-pulls cost 160 and 1,600 gems. Results, duplicates and pity follow the published rules; UR is above SSR. Insufficient funds are rejected. The free UR selector grants the confirmed choice once without spending gems or pity.'),
 ('UAT-09', 'Roster, squad & upgrades', 'View owned characters and their details; equip up to four owned squad members. Upgrading deducts the displayed credits and updates stats. Potential uses valid duplicate tokens. Changes persist after reload; invalid or unaffordable actions are rejected.'),
 ('UAT-10', 'Missions, daily gifts & exchange', 'Eligible mission and daily rewards add the displayed resources once and show their claimed state. Unmet goals cannot be claimed. Exchange purchases deduct the stated gems and add the stated resources; insufficient funds or a full energy bar are handled clearly.'),
 ('UAT-11', 'Navigation, display & settings', 'Home tiles, Back, account screens and dialogs work on the tested desktop/mobile viewport without blocking essential controls. Sound and Reduced Motion toggles work and persist after reload. Keyboard focus and command confirmation are usable.'),
 ('UAT-12', 'Busy-server & save protection', 'With an approved staging fault test, a busy server shows a clear retry/cooldown message, not false maintenance. A lost pull or purchase response can be confirmed without a second spend. Stale-tab writes require reload. Real maintenance blocks game actions.'),
]
SESSION = [
 ('Build / commit ID', 'Test date'),
 ('Tester name', 'Tester role / class'),
 ('Test account alias / ID', 'Account type: guest / linked'),
 ('Device / operating system', 'Browser / version'),
 ('Network condition', 'Audio / Reduced Motion state'),
]
FEEDBACK = [
 ('Onboarding & clarity', 'Were the tutorial, goals, targeting and command confirmations understandable?'),
 ('Pacing & game balance', 'Were combat, difficulty, progression and rewards fair and engaging?'),
 ('Performance & accessibility', 'Were loading, hit feedback, saving, mobile layout, audio and text readable and responsive?'),
 ('Overall player experience', 'What worked well? What should change before the public playtest?'),
]
DECISIONS = [
 ('Approved for release', 'All in-scope cases passed, with no unresolved Critical or Major defects.'),
 ('Conditionally approved', 'Only explicitly accepted non-blocking defects remain; owners and due dates are recorded below.'),
 ('Rejected / re-test required', 'Blocking issues or incomplete essential tests require fixes and another UAT session.'),
]

# ---------------- PDF: printable and fillable ----------------
W, H = A4
M = 42
CW = W - 2*M
BLUE = colors.HexColor('#1672B7')
INK = colors.HexColor('#17334B')
GRAY = colors.HexColor('#587084')
LINE = colors.HexColor('#B9CBD8')
PALE = colors.HexColor('#EDF5FB')
pdf = canvas.Canvas(str(OUT / f'{NAME}.pdf'), pagesize=A4)
pdf.setTitle('Gacha Debt - Blank User Acceptance Testing Form')
pdf.setAuthor('Gacha Debt')
style = ParagraphStyle('body', fontName='Helvetica', fontSize=9, leading=11.6, textColor=INK)
smallstyle = ParagraphStyle('small', parent=style, fontSize=8, leading=10)

def para(text, x, y, width, font_size=9, leading=None):
    st = ParagraphStyle('p', parent=style, fontSize=font_size, leading=leading or font_size*1.28)
    p = Paragraph(escape(text).replace('\n','<br/>'), st)
    _, h = p.wrap(width, 1000)
    p.drawOn(pdf, x, y-h)
    return y-h

def label(text, y):
    pdf.setFillColor(BLUE); pdf.setFont('Helvetica-Bold', 11)
    pdf.drawString(M, y-12, text)
    return y-23

def field(name, x, top, width, height, multi=False):
    pdf.acroForm.textfield(name=name, tooltip=name.replace('_',' '), x=x, y=top-height, width=width, height=height,
        value='', fontName='Helvetica', fontSize=8, borderWidth=0,
        fillColor=colors.white, textColor=INK, forceBorder=False,
        fieldFlags='multiline' if multi else '')

def start(page, subtitle):
    pdf.setFillColor(BLUE); pdf.rect(M, H-44, 27, 4, fill=1, stroke=0)
    pdf.setFont('Helvetica-Bold', 8); pdf.drawString(M+35, H-44, 'QUALITY ASSURANCE / PLAYTEST RELEASE VERIFICATION')
    pdf.setFillColor(INK); pdf.setFont('Helvetica-Bold', 20)
    pdf.drawString(M, H-75, 'GACHA DEBT')
    pdf.setFont('Helvetica', 12); pdf.drawString(M, H-94, 'User Acceptance Testing (UAT) Form')
    pdf.setFillColor(GRAY); pdf.setFont('Helvetica', 8)
    pdf.drawRightString(W-M, H-74, f'{page:02d} / 04')
    pdf.drawRightString(W-M, H-92, subtitle)
    pdf.setStrokeColor(LINE); pdf.line(M, 37, W-M, 37)
    pdf.setFont('Helvetica', 7.5); pdf.setFillColor(GRAY)
    pdf.drawString(M, 25, 'Gacha Debt - UAT record | Complete only after executing the tests')
    pdf.drawRightString(W-M, 25, f'Page {page} of 4')
    return H-113

def case_table(cases, y, height):
    widths = [37, 91, 232, 23, 23, CW-406]
    headings = ['ID', 'Game module', 'Expected behavior / acceptance criteria', 'Pass', 'Fail', 'Notes / issue ref.']
    x = M
    pdf.setFillColor(PALE); pdf.rect(M, y-24, CW, 24, fill=1, stroke=0)
    for head, width in zip(headings,widths):
        para(head, x+2, y-7, width-4, 7.5)
        x += width
    pdf.setStrokeColor(LINE); pdf.setLineWidth(.55)
    pdf.rect(M, y-24-len(cases)*height, CW, 24+len(cases)*height, fill=0, stroke=1)
    x=M
    for width in widths[:-1]:
        x+=width; pdf.line(x,y,x,y-24-len(cases)*height)
    y-=24
    for ident,module,criteria in cases:
        pdf.line(M,y,W-M,y)
        para(ident,M+4,y-9,widths[0]-8,8)
        para(module,M+widths[0]+5,y-9,widths[1]-10,9)
        para(criteria,M+sum(widths[:2])+6,y-8,widths[2]-12,8.6,10.8)
        for i, value in [(3,'Pass'),(4,'Fail')]:
            x=M+sum(widths[:i])+(widths[i]-10)/2
            pdf.acroForm.radio(name=f'{ident}_outcome', tooltip=f'{ident} result', value=value, selected=False,
                x=x,y=y-height/2-5,size=10,buttonStyle='check',shape='square',borderWidth=.7,
                borderColor=GRAY,fillColor=colors.white,textColor=INK)
        field(f'{ident}_notes',M+sum(widths[:5])+3,y-4,widths[5]-6,height-8,True)
        y-=height
    return y

y=start(1,'SESSION DETAILS + TEST CASES')
y=para(f'Target application: Gacha Debt | {URL}',M,y,CW,9)-12
y=label('1. Project & session identification',y)
for row,(left,right) in enumerate(SESSION):
    for col,txt in enumerate([left,right]):
        x=M+col*(CW/2)
        pdf.setFillColor(PALE); pdf.rect(x,y-34,CW/2,34,fill=1,stroke=0)
        para(txt,x+6,y-4,CW/2-12,7.6)
        field(f'session_{row}_{col}',x+6,y-15,CW/2-12,16)
        pdf.setStrokeColor(LINE); pdf.rect(x,y-34,CW/2,34,fill=0,stroke=1)
    y-=34
y-=13
y=label('2. Functional acceptance test cases',y)
y=para('Use a fresh test save for onboarding and prepared accounts for gated features. Mark Pass or Fail only after execution. Leave unrun results blank; note Blocked or Not run and the reason. Use approved staging for fault or traffic tests; never overload production.',M,y,CW,8.3)-10
y=case_table(CASES[:5],y,72)
assert y > 45, y
pdf.showPage()

y=start(2,'FUNCTIONAL TEST CASES / CONTINUED')
y=label('2. Functional acceptance test cases - continued',y)
y=para('Record actual outcomes or defect references in Notes. A passing checklist is a tester decision, not a pre-filled result. Where needed, ask the test coordinator for prepared data or a controlled failure scenario.',M,y,CW,8.4)-12
y=case_table(CASES[5:],y,80)
assert y > 45, y
pdf.showPage()

y=start(3,'ISSUES + PLAYER FEEDBACK')
y=label('3. Defect & issue log',y)
y=para('Severity: Critical = cannot play / lost progress / duplicate spend; Major = core feature broken; Minor = non-blocking defect or workaround; Enhancement = suggested improvement. Include device, evidence reference and reproduction steps. Never record passwords or session cookies.',M,y,CW,8.5)-12
widths=[45,58,252,CW-355]
headers=['Case / ref.','Severity','Issue, steps, expected vs. actual result','Evidence / owner / re-test']
x=M
pdf.setFillColor(PALE);pdf.rect(M,y-28,CW,28,fill=1,stroke=0)
for txt,ww in zip(headers,widths):
    para(txt,x+5,y-6,ww-10,8);x+=ww
pdf.setStrokeColor(LINE);pdf.rect(M,y-28-4*64,CW,28+4*64,fill=0,stroke=1)
x=M
for ww in widths[:-1]:
    x+=ww;pdf.line(x,y,x,y-28-4*64)
y-=28
for r in range(4):
    pdf.line(M,y,W-M,y);x=M
    for c,ww in enumerate(widths):
        field(f'issue_{r}_{c}',x+4,y-4,ww-8,56,True);x+=ww
    y-=64
y-=18
y=label('4. Overall usability & player experience',y)
for i,(title,prompt) in enumerate(FEEDBACK):
    pdf.setFillColor(PALE);pdf.rect(M,y-61,150,61,fill=1,stroke=0)
    para(title,M+6,y-6,138,9)
    para(prompt,M+6,y-22,138,7.5)
    pdf.setStrokeColor(LINE);pdf.rect(M,y-61,CW,61,fill=0,stroke=1);pdf.line(M+150,y,M+150,y-61)
    field(f'feedback_{i}',M+155,y-4,CW-160,53,True)
    y-=61
assert y>45,y
pdf.showPage()

y=start(4,'ACCEPTANCE DECISION + SIGN-OFF')
y=label('5. Test execution summary',y)
for i,txt in enumerate(['Passed','Failed','Blocked','Not run']):
    x=M+i*CW/4
    para(txt,x+5,y-5,CW/4-10,8.5)
    field(f'summary_{i}',x+5,y-21,CW/4-10,20)
    pdf.setStrokeColor(LINE);pdf.rect(x,y-46,CW/4,46,fill=0,stroke=1)
y-=61
y=label('6. Formal acceptance decision',y)
y=para('Select one decision. The tester and reviewer confirm only the scenarios actually executed for the build identified on page 1. Any unrun scope, unresolved defects or conditions must be documented below before approval.',M,y,CW,9)-13
for i,(title,condition) in enumerate(DECISIONS):
    pdf.acroForm.radio(name='acceptance_decision',tooltip='Release acceptance decision',value=['approved','conditional','retest'][i],selected=False,x=M+7,y=y-19,size=11,buttonStyle='check',shape='square',borderColor=GRAY,fillColor=colors.white,textColor=INK)
    para(title,M+28,y-5,188,9)
    para(condition,M+222,y-5,CW-230,8.5)
    pdf.setStrokeColor(LINE);pdf.rect(M,y-46,CW,46,fill=0,stroke=1)
    y-=46
y-=17
y=label('Release conditions, excluded scope & follow-up actions',y)
y=para('List defect references, required fixes, responsible owners, target dates and re-test requirements. Leave blank until reviewed.',M,y,CW,8.3)-7
pdf.setStrokeColor(LINE);pdf.rect(M,y-94,CW,94,fill=0,stroke=1)
field('release_conditions',M+5,y-5,CW-10,84,True)
y-=111
y=label('7. Sign-off',y)
widths=[137,139,139,CW-415]
headers=['Role','Printed name','Signature / typed name','Date']
x=M
pdf.setFillColor(PALE);pdf.rect(M,y-25,CW,25,fill=1,stroke=0)
for txt,ww in zip(headers,widths):
    para(txt,x+5,y-7,ww-10,8);x+=ww
pdf.setStrokeColor(LINE);pdf.rect(M,y-25-3*43,CW,25+3*43,fill=0,stroke=1)
x=M
for ww in widths[:-1]:
    x+=ww;pdf.line(x,y,x,y-25-3*43)
y-=25
for r,role in enumerate(['UAT tester / player','Developer / lead engineer','Instructor / product owner']):
    pdf.line(M,y,W-M,y);para(role,M+5,y-13,widths[0]-10,8.5);x=M+widths[0]
    for col,ww in enumerate(widths[1:]):
        field(f'signoff_{r}_{col}',x+4,y-5,ww-8,33,col==1);x+=ww
    y-=43
y-=12
para('Blank template - no tests, results, approval or signatures have been completed in advance. Copy additional issue-log pages if required.',M,y,CW,8)
assert y>53,y
pdf.save()

# ---------------- DOCX: editable, same four-page structure ----------------
doc=Document()
sec=doc.sections[0]
sec.page_width=Pt(W);sec.page_height=Pt(H)
sec.top_margin=Pt(38);sec.bottom_margin=Pt(38);sec.left_margin=Pt(M);sec.right_margin=Pt(M)
normal=doc.styles['Normal'];normal.font.name='Calibri';normal.font.size=Pt(9)
normal.paragraph_format.space_after=Pt(4)
normal.paragraph_format.line_spacing=1.05
for nm in ['Heading 1','Heading 2']:
    doc.styles[nm].font.name='Calibri';doc.styles[nm].font.color.rgb=RGBColor.from_string('1672B7')
doc.styles['Heading 1'].font.size=Pt(19);doc.styles['Heading 2'].font.size=Pt(11)
footer=sec.footer.paragraphs[0]
footer.paragraph_format.space_after=Pt(0)
r=footer.add_run('Gacha Debt - UAT record | Page ');r.font.size=Pt(8)
fld=OxmlElement('w:fldSimple');fld.set(qn('w:instr'),'PAGE');footer._p.append(fld)
footer.add_run(' | Complete only after executing the tests').font.size=Pt(8)

def dhead(sub):
    p=doc.add_paragraph('QUALITY ASSURANCE / PLAYTEST RELEASE VERIFICATION');p.runs[0].font.size=Pt(8)
    doc.add_heading('GACHA DEBT',0)
    p=doc.add_paragraph('User Acceptance Testing (UAT) Form');p.runs[0].font.size=Pt(14)
    p=doc.add_paragraph(sub);p.runs[0].font.color.rgb=RGBColor.from_string('587084');p.runs[0].font.size=Pt(8)

def table(headers,rows,widths=None,minheight=None,font=8.5):
    t=doc.add_table(rows=1, cols=len(headers));t.style='Table Grid';t.autofit=False
    for i,txt in enumerate(headers): t.rows[0].cells[i].text=txt
    repeat=OxmlElement('w:tblHeader');t.rows[0]._tr.get_or_add_trPr().append(repeat)
    for c in t.rows[0].cells:
        sh=OxmlElement('w:shd');sh.set(qn('w:fill'),'EDF5FB');c._tc.get_or_add_tcPr().append(sh)
        for run in c.paragraphs[0].runs:run.bold=True
    for data in rows:
        row=t.add_row()
        if minheight:row.height=Pt(minheight)
        no_split=OxmlElement('w:cantSplit');row._tr.get_or_add_trPr().append(no_split)
        for c,txt in zip(row.cells,data):c.text=txt
    if widths:
        for col,ww in zip(t.columns,widths):col.width=Pt(ww)
        for row in t.rows:
            for c,ww in zip(row.cells,widths):c.width=Pt(ww)
    for row in t.rows:
        for c in row.cells:
            margins=OxmlElement('w:tcMar')
            for edge in ['left','right']:
                node=OxmlElement(f'w:{edge}');node.set(qn('w:w'),'45');node.set(qn('w:type'),'dxa');margins.append(node)
            c._tc.get_or_add_tcPr().append(margins)
            for p in c.paragraphs:
                p.paragraph_format.space_before=Pt(1);p.paragraph_format.space_after=Pt(2)
                for r in p.runs:r.font.size=Pt(font)
    doc.add_paragraph().paragraph_format.space_after=Pt(0)
    return t

def dcases(items):
    return table(['ID','Game module','Expected behavior / acceptance criteria','Pass','Fail','Notes / issue ref.'],
        [(a,b,c,'\u2610','\u2610','') for a,b,c in items],[37,91,232,23,23,CW-406],minheight=66,font=8)

dhead('SESSION DETAILS + TEST CASES')
doc.add_paragraph(f'Target application: Gacha Debt | {URL}')
doc.add_heading('1. Project & session identification',2)
table(['Session detail','Entry','Session detail','Entry'],[(a,'',b,'') for a,b in SESSION],[110,143,110,CW-363],minheight=22,font=8)
doc.add_heading('2. Functional acceptance test cases',2)
doc.add_paragraph('Use a fresh save for onboarding and prepared accounts for gated features. Mark Pass or Fail only after execution. Leave unrun results blank; note Blocked or Not run and the reason. Use approved staging for fault/traffic tests, never production.')
dcases(CASES[:5])
doc.add_page_break()
dhead('FUNCTIONAL TEST CASES / CONTINUED')
doc.add_heading('2. Functional acceptance test cases - continued',2)
doc.add_paragraph('Record actual outcomes or issue references in Notes. Ask the test coordinator for prepared data or controlled failure scenarios where needed.')
dcases(CASES[5:])
doc.add_page_break()
dhead('ISSUES + PLAYER FEEDBACK')
doc.add_heading('3. Defect & issue log',2)
doc.add_paragraph('Severity: Critical = cannot play / lost progress / duplicate spend; Major = core feature broken; Minor = non-blocking defect or workaround; Enhancement = suggestion. Record reproduction steps and evidence; never record passwords or session cookies.')
table(['Case / ref.','Severity','Issue, steps, expected vs. actual result','Evidence / owner / re-test'],[('','','','')]*4,[45,58,252,CW-355],minheight=62)
doc.add_heading('4. Overall usability & player experience',2)
table(['Evaluation dimension / prompt','Tester observations & recommendations'],[(f'{a}\n{b}','') for a,b in FEEDBACK],[166,CW-166],minheight=54)
doc.add_page_break()
dhead('ACCEPTANCE DECISION + SIGN-OFF')
doc.add_heading('5. Test execution summary',2)
table(['Passed','Failed','Blocked','Not run'],[('','','','')],[CW/4]*4,minheight=29)
doc.add_heading('6. Formal acceptance decision',2)
doc.add_paragraph('Select one decision. The tester and reviewer confirm only the scenarios actually executed for the build identified on page 1. Document unrun scope, unresolved defects and conditions below before approval.')
table(['Select','Acceptance status','Condition / release notes'],[('\u2610',a,b) for a,b in DECISIONS],[30,178,CW-208],minheight=38)
doc.add_heading('Release conditions, excluded scope & follow-up actions',2)
doc.add_paragraph('List issue references, required fixes, responsible owners, target dates and re-test requirements.')
table(['Review notes'],[('',)],[CW],minheight=79)
doc.add_heading('7. Sign-off',2)
table(['Role','Printed name','Signature / typed name','Date'],[(role,'','','') for role in ['UAT tester / player','Developer / lead engineer','Instructor / product owner']],[137,139,139,CW-415],minheight=37)
doc.add_paragraph('Blank template - no results, approval or signatures have been completed in advance. Copy additional issue-log pages if required.')
doc.core_properties.title='Gacha Debt - Blank User Acceptance Testing Form'
doc.core_properties.subject='Blank game-specific user acceptance testing checklist and release sign-off'
doc.core_properties.author='Gacha Debt'
doc.save(OUT / f'{NAME}.docx')
print('Created:', OUT / f'{NAME}.pdf', 'and', OUT / f'{NAME}.docx')
