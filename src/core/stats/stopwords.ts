/**
 * Stopwords do pt-BR (lista própria) usadas no ranking de palavras (`topWords`).
 *
 * As chaves estão em minúsculas, com e sem acento (o WhatsApp tem as duas grafias). Palavras com menos de
 * 3 letras já ficam fora do ranking pela regra de tamanho, mas as mais comuns estão aqui também para a lista
 * servir sozinha. Inclui internetês ("vc", "pq", "tb", "tbm", "q", "ta", "tá", "né") e muletas de conversa
 * ("tipo", "então", "aí").
 */
const LIST = `
a à ao aos as às o os um uma uns umas
de da das do dos dum duma num numa no na nos nas em
e é ou mas nem que se porque porquê por pelo pela pelos pelas para pra pro pras pros
com sem sob sobre entre até após ante contra desde perante
eu tu ele ela nós vós eles elas você voce vocês voces vc vcs
me te se lhe nos vos lhes mim ti si comigo contigo conosco
meu minha meus minhas teu tua teus tuas seu sua seus suas nosso nossa nossos nossas dele dela deles delas
este esta estes estas esse essa esses essas aquele aquela aqueles aquelas isto isso aquilo
aqui ali lá la aí ai cá ca
qual quais quem quando onde como quanto quanta quantos quantas
muito muita muitos muitas pouco pouca poucos poucas mais menos tão tao tanto tanta tantos tantas
todo toda todos todas tudo nada algo alguém alguem ninguém ninguem outro outra outros outras
mesmo mesma mesmos mesmas cada qualquer algum alguma alguns algumas nenhum nenhuma
já ja ainda também tambem só so sim não nao nunca sempre agora depois antes então entao logo bem mal
lo la los las
ser sou és é somos são sao era eram fui foi fomos foram seja sejam sendo sido será sera serão serao seria
estar estou está esta estamos estão estao estava estavam esteve estive estiveram estou tô to
ter tenho tem temos têm teem tinha tinham teve tive tiveram tendo tido terá tera teria
haver há ha havia houve
fazer faz fiz fez fazendo feito
ir vou vai vamos vão vao ia indo
poder pode posso podia
dar dá da deu
ver vi
dizer disse diz
saber sei sabe
achar acho
querer quero quer
q pq pq tb tbm tmb ta tá né ne nao n eh vcs mt mto mta msm cmg ctg dps hj vdd blz vlw obg pfv pf tipo ok
oi olá ola
http https www
`;

/** Conjunto de stopwords (minúsculas). */
export const STOPWORDS: ReadonlySet<string> = new Set(LIST.split(/\s+/).filter(Boolean));
