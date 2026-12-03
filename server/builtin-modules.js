// The two modules that ship with the app, listed beside the installed modules. They are always on and cannot be removed (for
// now); their permissions are the built-in ones on the Roles tab. The Conference declares its workspace here, in code, as an
// installed module does in its module.json (`surfaces.workspace`; server/module-workspaces.js): it is a tab while the person
// has the conference.
'use strict';

const BUILTIN_MODULES = [
  { id: 'conference', name: 'Conference', icon: 'video', workspace: {}, description: 'Voice and video for the {space}: the tiles, the toolbar, reactions, {asides} and the OBS views.', permissions: 'Share their screen, Use reactions, and the {Asides} group', switchable: true, setting: 'conferenceEnabled', needs: 'Needs a LiveKit server.', turnOff: 'Video and audio stop for everyone in every {space}. Chat, presence and {modules} keep working.', turnOn: 'Voice and video for the {space}. It needs a LiveKit server.' },
  { id: 'chat', name: 'Chat', icon: 'message', description: 'Text chat for the {space}, with pictures and formatting.', permissions: 'Send chat messages and Send pictures in chat' },
];

module.exports = { BUILTIN_MODULES };
