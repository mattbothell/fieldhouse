// The user agreement people accept before adding sources. When the text changes,
// raise the version: everyone is asked to accept the new version, and the admin's
// agreement log shows which version each acceptance was for.
export const EULA = {
  version: 1,
  date: 'November 27, 2026',
  title: 'Fieldhouse User Agreement',
  sections: [
    ['What Fieldhouse is', 'Fieldhouse is a sports calendar and live scores service. It shows schedules, scores, stats and rosters from public sports data. Fieldhouse does not provide, host or sell any video.'],
    ['Your sources', 'The video features play only sources that you add yourself, such as an IPTV subscription, an add-on, an antenna tuner, your own media server or a stream link. You may add only services that you are legally entitled to use, such as a subscription you pay for or a free service that is licensed to distribute the content.'],
    ['Not allowed', 'You may not use Fieldhouse with unlicensed or pirated streams, with logins that aren\'t yours, or to record, rebroadcast or share streams with anyone else.'],
    ['Your responsibility', 'You are solely responsible for the sources you add and how you use them. The administrator may remove sources or end your access at any time. Fieldhouse is provided as is, without warranties.'],
    ['Record of acceptance', 'When you accept, Fieldhouse stores your username, the date and time, your IP address, your device and this agreement\'s version.'],
  ],
  checkbox: 'I have read the agreement and will only use Fieldhouse with services I\'m legally entitled to use.',
};
