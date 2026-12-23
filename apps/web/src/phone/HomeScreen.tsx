/** Charm Studio as an app of its own on the phone: how to put it on the Home Screen. */
import { dialogFocus, trapTab } from '../ui/dialogFocus';
import { useShared } from '../state/sharedDesigns';

/** It runs from the Home Screen already. */
export const onHomeScreen = (): boolean => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

export function HomeScreen({ onClose }: { onClose: () => void }) {
  const shared = useShared((s) => s.offered);
  return <div className="modal-backdrop">
    <div ref={dialogFocus} tabIndex={-1} className="modal phone-home" role="dialog" aria-modal="true" aria-labelledby="home-title" onKeyDown={(e) => { if (e.key === 'Escape') onClose(); trapTab(e, e.currentTarget); }}>
      <div className="modal-head"><h2 id="home-title">Put on Home Screen</h2></div>
      <div className="modal-body">
        <h3>iPhone, in Safari</h3>
        <ol><li>Tap the Share button.</li><li>Choose “Add to Home Screen”.</li><li>Tap Add.</li></ol>
        <h3>Android, in Chrome</h3>
        <ol><li>Tap the three dots.</li><li>Choose “Add to Home screen” or “Install app”.</li><li>Tap Install or Add.</li></ol>
        <p>{shared ? 'Designs in the shared folder are there too.' : 'On an iPhone, designs you made in Safari before do not move along by themselves, unless the shared folder on your computer is on.'}</p>
      </div>
      <div className="modal-actions"><button type="button" className="phone-primary" onClick={onClose}>Done</button></div>
    </div>
  </div>;
}
