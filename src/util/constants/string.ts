export const DICTIONARY = {
  RESPONSE: {
    MESSAGE: {
      INTERNAl: {
        INCORRECT_CALLBACK_RETURN:
          'It is missing at some callback, middleware or controller the return with a valid object containg required properties (statusCode, body)'
      },
      BAD_GATEWAY:
        'Desculpe, ocorreu um problema ao acessar o recurso solicitado, a resposta não foi enviada. Por favor, tente novamente mais tarde.',
      INVALID_DATA:
        'foram fornecidos valores inválidos na operação de {value}.',
      OK: '{value} com sucesso.',
      BAD_REQUEST: 'Por favor, valide os dados e tente novamente.',
      UNAUTHORIZED: 'Você não tem permissão para acessar esse conteúdo.',
      DEDUPLICATION_KEY: {
        INVALID:
          'O header "Deduplication-Key" deve ter de 1 a 255 caracteres visíveis, sem espaços',
        DUPLICATE:
          'A chave de deduplicação informada já foi utilizada. Use uma chave nova para uma nova operação',
        UNAVAILABLE:
          'Não foi possível validar a chave de deduplicação. Tente novamente'
      },
      REQUEST_LOCK: {
        BUSY: 'Já existe uma operação em andamento para este recurso. Tente novamente em instantes',
        UNAVAILABLE: 'Não foi possível iniciar a operação. Tente novamente'
      },
      INTERNAL_SERVER_ERROR:
        'Ops. Ocorreu um erro em nossos servidores. Tente novamente mais tarde.',
      NOT_FOUND: '{value} não encontrado(a).',
      NONE_WAS_FOUND: 'Nenhum {value} foi encontrado.',
      LOCALS: {
        TELECALL_SUBSCRIPTION_INACTIVE:
          'Esta inscrição encontra-se inativa atualmente.'
      }
    },
    DESCRIPTION: {
      INTERNAL_SERVER_ERROR: 'Ocorreu um erro em nossos servidores',
      UNAUTHORIZED:
        'Falha ao autenticar. O Authorization fornecido é inválido ou está expirado'
    }
  }
};
