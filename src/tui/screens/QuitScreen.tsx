// Asked before quitting while downloads are still running.

import { Confirm, CONFIRM_HINTS } from '../components/Dialogs';
import { Frame } from '../components/Frame';
import { Line } from '../components/Line';
import { useApp } from '../context';
import { useJobs } from '../hooks/useJobs';
import { plural } from '../text';

export function QuitScreen() {
  const app = useApp();
  const running = useJobs(app.engine.manager).filter((j) => j.status === 'running' || j.status === 'processing').length;
  return (
    <Frame title="Quit" hints={CONFIRM_HINTS}>
      <Line />
      <Confirm
        title="Quit Siphon?"
        detail={`${plural(running, 'download is', 'downloads are')} still running. Quitting pauses ${running === 1 ? 'it' : 'them'}; the partial files are kept and you can resume next time.`}
        width={app.size.width}
        onYes={app.quitNow}
        onNo={app.pop}
      />
    </Frame>
  );
}
