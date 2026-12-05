"""Regenerates the screenshot walkthrough PDF from the running app with sample (invented) data.
Needs: pip install playwright reportlab pillow && playwright install chromium
Run from the project root:  python tools/walkthrough.py"""
import datetime, io, json, os, signal, subprocess, tempfile, time, urllib.request
from PIL import Image
from playwright.sync_api import sync_playwright
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader, simpleSplit
from reportlab.pdfgen import canvas

VERSION = '1.1'
PORT = 3199
BASE = f'http://127.0.0.1:{PORT}'
TODAY = (datetime.datetime.utcnow() + datetime.timedelta(hours=5.5)).date().isoformat()

def api(path, body=None, token=None):
    req = urllib.request.Request(BASE + '/api' + path, data=json.dumps(body).encode() if body is not None else None,
                                 headers={'Content-Type': 'application/json', **({'Authorization': 'Bearer ' + token} if token else {})})
    return json.load(urllib.request.urlopen(req))

def seed():
    o = api('/auth/register-org', {'orgName': 'Sample Builders', 'name': 'Sample Owner', 'phone': '9000000001', 'pin': '123456'})['token']
    p = api('/projects', {'name': 'Sample House', 'client': 'Sample Client', 'site': 'Miyapur', 'start': TODAY, 'end': '2027-06-30', 'value': 1500000, 'template': 'Residential'}, o)['id']
    api(f'/boq/{p}', {'section': 'Brickwork', 'item': '9 inch wall', 'unit': 'cum', 'qty': 10, 'rate': 5000}, o)
    w = api('/workers', {'name': 'Sample Mason', 'phone': '9000000009', 'skill': 'Mason', 'rate': 600}, o)['id']
    a = api('/attendance', {'projectId': p, 'workerId': w, 'date': TODAY, 'status': 'present', 'ot': 2}, o)
    api('/team', {'name': 'Sample Supervisor', 'phone': '9000000002', 'pin': '123456', 'role': 'supervisor'}, o)
    api(f'/stock/{p}', {'name': 'Cement', 'unit': 'bags', 'required': 100, 'onHand': 30, 'inTransit': 20}, o)
    api(f'/milestones/{p}', {'list': [{'name': 'Foundation', 'pct': 40}, {'name': 'Finishing', 'pct': 60}]}, o)
    api(f'/bills/{p}', {'workToDate': 100000, 'retentionPct': 5}, o)
    api('/ledger', {'date': TODAY, 'memo': 'Cement purchase', 'lines': [{'account': 'Materials', 'debit': 5000}, {'account': 'Cash', 'credit': 5000}]}, o)
    api(f'/dpr/{p}', {'date': TODAY, 'note': 'Brickwork started on ground floor.'}, o)
    profile = {'skills': ['Mason'], 'area': 'Miyapur', 'rate': 800, 'adult': True, 'consent': True}
    worker = api('/auth/register-public', {'role': 'worker', 'name': 'Sample Worker', 'phone': '9111111111', 'pin': '123456', **profile})
    home = api('/auth/register-public', {'role': 'hirer', 'name': 'Sample Homeowner', 'phone': '9222222222', 'pin': '123456'})['token']
    job = api('/rozgar/jobs', {'title': 'Wall repair', 'skill': 'Mason', 'area': 'Miyapur', 'rate': 850, 'date': TODAY}, home)
    api('/rozgar/request', {'jobId': job['id'], 'workerId': worker['user']['id']}, home)
    api('/rozgar/jobs', {'title': 'Compound wall plaster', 'skill': 'Mason', 'area': 'Miyapur', 'rate': 900, 'date': TODAY}, home)
    return o, worker['token'], home

PUBLIC = [('', 'Start page', 'Choose what you want to do: find work, hire, or run a company.'),
          ('signin/worker', 'Register as a worker', 'Fill name, mobile, PIN and skill. Tick both boxes and tap Register.'),
          ('workflow', 'Work flow', 'The steps of a job. Tap a step to see its modules.'),
          ('modules', 'All modules', 'Seven groups. Tap a group.'),
          ('group/site', 'Inside a group', 'Modules and their agents, marked Working, Preview or Planned.'),
          ('help', 'Help', 'Download this walkthrough from here.')]
OWNER = [('', 'Company home', 'Large buttons for each job.'), ('projects', 'Projects', 'Tap New project to add one.'), ('boq', 'BOQ', 'Add items or paste from Excel.'),
         ('workers', 'Workers', 'Add each worker with daily rate.'), ('attendance', 'Attendance', 'Mark each worker and tap Save.'), ('dpr', 'Daily report', 'Type or speak, then Save.'),
         ('wages', 'Wages', 'Approve attendance, then record payments already made.'), ('procure', 'Procurement', 'Material need, vendor checks, bid comparison.'),
         ('finance', 'Finance', 'Milestones, running bills, ledger.'), ('agents', 'Agents', 'Tap Run checks.'), ('team', 'Team', 'Add staff and roles.'), ('audit', 'Audit log', 'Who did what.')]
HIRER = [('post', 'Post work', 'Describe the work and tap Post work.'), ('search', 'Find workers', 'Send a request to a worker.'), ('assist', 'Help register', 'Register a worker without a smartphone.')]
WORKER = [('', 'Worker home', 'Only what a worker needs.'), ('rozgar', 'Find work', 'Tap Apply on a job.'), ('messages', 'Messages', 'Reply 1 for yes, 2 for no (practice SMS).'), ('bookings', 'My bookings', 'Accept, start, confirm money received.')]

def main():
    db = os.path.join(tempfile.mkdtemp(), 'walk.sqlite')
    server = subprocess.Popen(['npx', 'tsx', 'server/index.ts'], env={**os.environ, 'PORT': str(PORT), 'DB_FILE': db, 'NODE_ENV': 'development'}, start_new_session=True, stdout=subprocess.DEVNULL)
    try:
        for _ in range(60):
            try: urllib.request.urlopen(BASE); break
            except Exception: time.sleep(0.5)
        owner, worker, hirer = seed()
        shots = []
        with sync_playwright() as p:
            browser = p.chromium.launch()
            def run(section, token, screens):
                ctx = browser.new_context(viewport={'width': 390, 'height': 780}, device_scale_factor=1.5)
                if token: ctx.add_init_script(f"localStorage.setItem('token','{token}')")
                page = ctx.new_page()
                errors = []
                page.on('pageerror', lambda e: errors.append(str(e)))
                def grab(title, text):
                    page.wait_for_timeout(700)
                    shots.append((section, title, text, page.screenshot(type='jpeg', quality=70)))
                for route, title, text in screens:
                    page.goto(f'{BASE}/#/{route}'); page.wait_for_selector('main')
                    if route == 'agents': page.wait_for_timeout(600); page.get_by_role('button', name='Run checks').click()
                    grab(title, text)
                    if section == 'Getting started' and route == '':
                        page.get_by_role('button', name='Menu').click(); grab('The menu', 'Tap the three lines to move anywhere.'); page.get_by_role('button', name='Menu').click()
                assert not errors, errors
                ctx.close()
            run('Getting started', None, PUBLIC)
            run('Construction company', owner, OWNER)
            run('Hiring', hirer, HIRER)
            run('Worker', worker, WORKER)
            browser.close()
    finally:
        os.killpg(server.pid, signal.SIGTERM)

    out = f'public/BuildCOSE_Walkthrough_v{VERSION}.pdf'
    c = canvas.Canvas(out, pagesize=A4); W, H = A4
    c.setFont('Helvetica-Bold', 20); c.drawString(40, H - 80, 'RaMYOS BuildCOSE'); c.setFont('Helvetica', 14)
    for i, line in enumerate([f'Walkthrough, version {VERSION}', 'All names and figures in the pictures are invented samples.', 'Use test data only. SMS is practice only; no money moves.',
                              'To move around: menu (three lines), Back button, app name = home.']):
        c.drawString(40, H - 120 - i * 24, line)
    c.showPage()
    sw = 330; sh = sw * 780 / 390
    for n, (section, title, text, data) in enumerate(shots, 1):
        c.setFont('Helvetica', 11); c.drawString(40, H - 36, section)
        c.setFont('Helvetica-Bold', 15); c.drawString(40, H - 58, f'{n}. {title}')
        c.setFont('Helvetica', 12)
        for i, line in enumerate(simpleSplit(text, 'Helvetica', 12, W - 80)): c.drawString(40, H - 78 - i * 15, line)
        x, y = (W - sw) / 2, H - 100 - sh
        c.drawImage(ImageReader(io.BytesIO(data)), x, y, sw, sh); c.rect(x, y, sw, sh); c.showPage()
    c.save()
    print(out, len(shots), 'screens', os.path.getsize(out) // 1024, 'KB')

main()
