/** What the Print page of a 3D model and that of its design in Edit have to know of each other. */
import type { Project } from '@charm-studio/document';
import { useApp } from '../state/app';
import { useEffect, useState } from 'react';
import { designOfModel, savedLoosePegs, useShared } from '../state/sharedModel';
import { docOfTab } from '../state/tabs';
import { useUiMode } from '../state/uiMode';
import { modelInView, useModel } from '../split/model';
import { Problem } from '../ui/Problem';

/** On the Print page of a 3D model: its design in Edit, when settings came with the file of that. */
export function useFileOfModel(): Project | null {
  const here = useUiMode((s) => s.tab === 'print' && s.from === 'splitter'), model = useModel((s) => modelInView(s)), tab = useShared(() => designOfModel()?.tab ?? null);
  const project = here && model && tab !== null ? docOfTab(tab)?.project : null;
  return project?.printing.fromFile ? project : null;
}

/** The loose pegs are made for the model and are not in its design. Said wherever a file of the design is saved or offered. */
export function PegsLeft() {
  const id = useApp((s) => s.project.id), model = useFileOfModel(), mine = useShared(() => designOfModel()?.project ?? null), loose = useModel((s) => !!s.joined?.pegs.length);
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => {
    if (model || mine === id) return;
    let current = true;
    void savedLoosePegs(id).then((has) => { if (current) setSaved(has ? id : null); });
    return () => { current = false; };
  }, [id, mine, model]);
  const hasLoosePegs = model || mine === id ? loose : saved === id;
  if (!hasLoosePegs) return null;
  return <Problem severity="warning" testId="pegs-left" message={model ? 'With the settings of the file, the loose pegs are left out.' : 'The loose pegs are not in this file. For them, go to Join and then to Print.'} />;
}
