// About AutoMeet.

import { AUTHOR, COPYRIGHT_YEAR, REPO_URL } from '../src/lib/constants.js';
import { backHeader } from './components.js';
import { h } from './dom.js';
import { LOGO, icon } from './icons.js';

export function createAboutView({ onClose }) {
  const version = chrome.runtime.getManifest().version;
  const el = h(
    'section',
    { class: 'view' },
    backHeader({ title: 'About', onBack: onClose }),
    h(
      'div',
      { class: 'scroll about' },
      h('span', { class: 'about-mark', html: LOGO.replace('width="26" height="26"', 'width="56" height="56"') }),
      h('h2', { class: 'about-name' }, 'AutoMeet'),
      h('p', { class: 'muted' }, `Version ${version}`),
      h('p', { class: 'about-text' }, 'Joins your scheduled Google Meet and Zoom meetings with the camera and microphone off, and can leave when you want. Everything stays in your browser.'),
      h('p', { class: 'about-credit' }, `Made by ${AUTHOR}`),
      h('p', { class: 'muted' }, `© ${COPYRIGHT_YEAR} ${AUTHOR}`),
      h('a', { class: 'btn', href: REPO_URL, target: '_blank', rel: 'noopener', html: `<span>View on GitHub</span>${icon('external', 14)}` }),
      h('p', { class: 'hint about-url' }, REPO_URL.replace('https://', '')),
    ),
  );
  return { el };
}
