// Edits the options every new download starts from.

import { useState } from 'react';
import { defaultOptions } from '../../core/options';
import { defaultDownloadDir } from '../../core/paths';
import { useApp } from '../context';
import { OptionsEditor } from '../options/OptionsEditor';

export function DefaultsScreen() {
  const app = useApp();
  const { store } = app.engine;
  const [options, setOptions] = useState(store.settings.defaults);
  return (
    <OptionsEditor
      title="Settings > Default options"
      options={options}
      onChange={(next) => setOptions(store.updateSettings({ defaults: next }).defaults)}
      onDone={() => {
        app.pop();
        app.notify('Default options saved. New downloads start from them.', 'ok');
      }}
      resetTo={() => defaultOptions(store.settings.defaults.outputDir || defaultDownloadDir())}
      resetLabel="Siphon's original settings"
    />
  );
}
