import { BlockList, isIP } from 'node:net';
import { DomainError } from './errors';

const privateNetworks = new BlockList();
privateNetworks.addSubnet('0.0.0.0', 8);
privateNetworks.addSubnet('10.0.0.0', 8);
privateNetworks.addSubnet('100.64.0.0', 10);
privateNetworks.addSubnet('127.0.0.0', 8);
privateNetworks.addSubnet('169.254.0.0', 16); // includes cloud metadata endpoints
privateNetworks.addSubnet('172.16.0.0', 12);
privateNetworks.addSubnet('192.168.0.0', 16);
privateNetworks.addAddress('::', 'ipv6');
privateNetworks.addAddress('::1', 'ipv6');
privateNetworks.addSubnet('fc00::', 7, 'ipv6');
privateNetworks.addSubnet('fe80::', 10, 'ipv6');

/**
 * Keeps tenants from using this service to reach the internal network (SSRF).
 * Checks the URL as written, not what its host resolves to: see the README.
 */
export function parseWebhookUrl(text: string, allowPrivateHosts: boolean): string {
  if (!URL.canParse(text)) throw invalidUrl('The webhook URL is not valid');

  const url = new URL(text);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw invalidUrl('The webhook URL must use http or https');
  }
  if (url.username || url.password) {
    throw invalidUrl('The webhook URL must not include credentials');
  }
  if (!allowPrivateHosts && isPrivateHost(url.hostname)) {
    throw invalidUrl('The webhook URL must not point to a private network');
  }
  return url.toString();
}

function isPrivateHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost')) return true;

  const ipVersion = isIP(host);
  return ipVersion !== 0 && privateNetworks.check(host, ipVersion === 6 ? 'ipv6' : 'ipv4');
}

const invalidUrl = (message: string) => new DomainError('INVALID_DATA', message);
