// mobile/src/__tests__/apiConfig.test.ts — SI-3.3.1, SI-3.3.2
import { hostFromDevServer, normalizeApiUrl, resolveApiBaseUrl } from '../api/config';

describe('normalizeApiUrl', () => {
  it('/api/v1 öneki yoksa ekler', () => {
    expect(normalizeApiUrl('http://10.127.135.80:8000')).toBe('http://10.127.135.80:8000/api/v1');
  });
  it('önek varsa ikinci kez eklemez, sondaki / işaretini siler', () => {
    expect(normalizeApiUrl('http://10.0.0.5:8000/api/v1/')).toBe('http://10.0.0.5:8000/api/v1');
  });
  it('Windows cmd set komutunun bıraktığı boşluk ve tırnakları temizler', () => {
    expect(normalizeApiUrl(' "http://10.0.0.5:8000" ')).toBe('http://10.0.0.5:8000/api/v1');
    expect(normalizeApiUrl('http://10.0.0.5:8000 ')).toBe('http://10.0.0.5:8000/api/v1');
  });
  it('şema yoksa http ekler', () => {
    expect(normalizeApiUrl('10.0.0.5:8000')).toBe('http://10.0.0.5:8000/api/v1');
  });
  it('https adresini korur', () => {
    expect(normalizeApiUrl('https://api.healthbite.tr')).toBe('https://api.healthbite.tr/api/v1');
  });
  it('boş değerde null döner', () => {
    expect(normalizeApiUrl(undefined)).toBeNull();
    expect(normalizeApiUrl('   ')).toBeNull();
  });
});

describe('hostFromDevServer', () => {
  it('Expo Go hostUri değerinden IP alır', () => {
    expect(hostFromDevServer('10.127.135.80:8081')).toBe('10.127.135.80');
    expect(hostFromDevServer('exp://10.127.135.80:8081/--/')).toBe('10.127.135.80');
  });
  it('boşta null döner', () => {
    expect(hostFromDevServer(null)).toBeNull();
  });
});

describe('resolveApiBaseUrl', () => {
  it('ortam değişkeni öncelikli', () => {
    expect(resolveApiBaseUrl('http://1.2.3.4:8000', '10.0.0.9:8081')).toBe('http://1.2.3.4:8000/api/v1');
  });
  it('değişken yoksa Metro sunucusunun IP adresini kullanır', () => {
    expect(resolveApiBaseUrl(undefined, '10.127.135.80:8081')).toBe('http://10.127.135.80:8000/api/v1');
  });
  it('hiçbiri yoksa localhost', () => {
    expect(resolveApiBaseUrl(undefined, null)).toBe('http://localhost:8000/api/v1');
  });
});
