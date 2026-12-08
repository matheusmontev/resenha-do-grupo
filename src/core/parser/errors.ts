/** Motivos pelos quais um arquivo pode ser recusado pelo leitor/parser. */
export type ParseErrorCode =
  | 'empty'
  | 'too_large'
  | 'invalid_zip'
  | 'zip_without_txt'
  | 'unsupported_format'
  | 'unsupported_language'
  | 'too_few_participants';

/** Mensagens em pt-BR prontas para mostrar ao usuário (o que houve + o que fazer). */
export const PARSE_ERROR_MESSAGES: Readonly<Record<ParseErrorCode, string>> = {
  empty:
    'Esse arquivo está vazio. Exporte a conversa de novo pelo WhatsApp (Mais opções → Exportar conversa) e envie o arquivo gerado.',
  too_large:
    'Esse arquivo é grande demais para abrir aqui. Exporte a conversa de novo escolhendo "Sem mídia" e envie o arquivo gerado.',
  invalid_zip:
    'Não conseguimos abrir esse .zip: ele parece estar corrompido ou incompleto. Exporte a conversa de novo e envie o arquivo sem alterar.',
  zip_without_txt:
    'Esse .zip não tem o arquivo de texto da conversa. Envie o .zip gerado pelo WhatsApp em "Exportar conversa" (ele traz um arquivo .txt dentro).',
  unsupported_format:
    'Esse arquivo não parece ser uma conversa exportada do WhatsApp. Use a opção "Exportar conversa" do WhatsApp e envie o .txt ou o .zip gerado.',
  unsupported_language:
    'Por enquanto só entendemos exportações em português. Mude o idioma do WhatsApp (ou do celular) para português, exporte a conversa de novo e tente outra vez.',
  too_few_participants:
    'Precisamos de pelo menos 2 pessoas mandando mensagem para montar a resenha. Confira se exportou a conversa certa.',
};

/** Erro do leitor/parser com código estável e mensagem amigável em pt-BR. */
export class ParseError extends Error {
  readonly code: ParseErrorCode;

  constructor(code: ParseErrorCode, message: string = PARSE_ERROR_MESSAGES[code]) {
    super(message);
    this.name = 'ParseError';
    this.code = code;
  }
}
