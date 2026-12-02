"""Return only a validated Atlas DNS target, never a connection string or credentials."""
import re
import node_config
from managed_hosting import read_hosting

KEYS = ('MONGODB_URI', 'MONGODB_URL', 'MONGO_URI', 'MONGO_URL')
HOST = re.compile(r'(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+mongodb\.net', re.ASCII)


def atlas_target(values):
    present = [values[key] for key in KEYS if key in values]
    if not present:
        return {'state': 'not-configured'}
    if len(set(present)) != 1:
        return {'state': 'ambiguous'}
    # Only a single public Atlas seed; no options, credentials or path leave this function.
    match = re.fullmatch(r'(mongodb(?:\+srv)?)://([^/?#]+)(?:[/?#].*)?', present[0])
    if not match:
        return {'state': 'unsupported'}
    scheme, authority = match.groups()
    host = authority.rsplit('@', 1)[-1].lower()
    if scheme == 'mongodb' and host.endswith(':27017'):
        host = host[:-6]
    if not HOST.fullmatch(host):
        return {'state': 'unsupported'}
    return {'state': 'ready', 'host': host, 'srv': scheme == 'mongodb+srv'}


def status(target):
    read_hosting(target)
    return {'ok': True, 'atlas': atlas_target(node_config.load(target)['values'])}
