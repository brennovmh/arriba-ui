import log from 'electron-log/main';

log.initialize();
log.transports.file.resolvePathFn = () => 'arriba-ui.log';

export default log;
