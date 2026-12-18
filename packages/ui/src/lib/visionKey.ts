/** Chave da API da leitura por IA: só na memória da aba/janela, nunca em disco. */
let key = '';

export function getVisionKey(): string {
  return key;
}

export function setVisionKey(value: string): void {
  key = value.trim();
}
