"""Run from repository root with a fresh Firefox WebDriver profile."""
import json, os, shutil, tempfile, time, threading
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from functools import partial
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.support.ui import WebDriverWait

server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory='apps/playground'))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/'
options=webdriver.FirefoxOptions()
options.add_argument('-headless')
if os.getenv('FIREFOX'): options.binary_location=os.environ['FIREFOX']
with tempfile.TemporaryDirectory() as temp, webdriver.Firefox(service=Service(executable_path=shutil.which("geckodriver")),options=options) as driver:
    print(driver.capabilities['browserVersion'],flush=True)
    driver.get(url)
    site=driver.current_window_handle
    build=Path('apps/extension/.output/firefox-mv3')
    identity=driver.install_addon(str(build.resolve()),temporary=True)
    print('Production temporary install',identity,flush=True)
    driver.uninstall_addon(identity)
    test=Path(temp)/'test'
    shutil.copytree(build,test)
    manifest=test/'manifest.json'
    config=json.loads(manifest.read_text())
    config['host_permissions']=['http://127.0.0.1/*']
    config['background']['scripts'].append('open-test.js')
    manifest.write_text(json.dumps(config))
    (test/'open-test.js').write_text("""browser.tabs.create({active:false,url:'popup.html'})""")
    # Firefox WebDriver does not control extension page DOM. The test-only
    # popup driver clicks the compiled UI and reports fixed test markers.
    html=test/'popup.html'
    html.write_text(html.read_text().replace('</body>', '<script src="driver.js"></script></body>'))
    (test/'driver.js').write_text("""
    const delay=ms=>new Promise(r=>setTimeout(r,ms))
    async function until(s){
      for(let i=0;i<80;i++){
        const el=Array.from(document.querySelectorAll('button')).find(b=>!b.disabled&&b.textContent.includes(s))
        if(el)return el
        await delay(150)
      }
      throw Error(s)
    }
    async function mark(stage){
      await browser.tabs.create({url:'"""+url+"""#'+stage,active:false})
    }
    async function test(){
      (await until("Enable capture")).click()
      await until("Pause capture")
      await mark('enabled')
      for(let i=0;i<45;i++){
        const [tab]=await browser.tabs.query({active:true,currentWindow:true})
        if(await browser.action.getBadgeText({tabId:tab.id})==='1')break
        await delay(300)
      }
      (await until("Refresh history")).click()
      ;(await until("Train to Paris")).click()
      ;(await until("Restore field")).click()
      for(let i=0;i<50;i++){
        if(document.querySelector('[role=status]')?.textContent.includes('Restored and verified'))return mark('verified')
        await delay(150)
      }
      throw Error('verification')
    }
    test().catch(e=>mark('failure-'+encodeURIComponent(e.message)))
    """)
    driver.install_addon(str(test),temporary=True)
    wait=WebDriverWait(driver,25)
    def check_stage(index,expected):
        wait.until(lambda d:len(d.window_handles)>index)
        driver.switch_to.window(driver.window_handles[index])
        wait.until(lambda d:'#' in d.current_url)
        assert driver.current_url.endswith('#'+expected),driver.current_url
        driver.switch_to.window(site)
    check_stage(2,'enabled')
    time.sleep(.6)
    driver.find_element(By.ID,'letter').send_keys('Train to Paris')
    driver.find_element(By.ID,'title').click()
    time.sleep(.8)
    driver.refresh()
    wait.until(lambda d:d.find_element(By.ID,'letter').get_attribute('value')=='Train to Paris')
    check_stage(3,'verified')
    print('Firefox: capture, reload, preview, restore and verification passed')
