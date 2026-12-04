import type { ServiceContentByLocale } from "./types";

// Server-rendered copy under the trademark search order form. The form carries
// the transactional intent ("order a trademark search"); this block carries the
// informational intent the trademark keyword cluster actually searches for
// ("trademark search canada", "cipo trademark search"), plus the FAQPage
// structured data. What we order and deliver mirrors src/lib/trademarkSearch.ts
// and TrademarkSearchBody.tsx.
//
// Scope discipline: every sentence here describes the SEARCH DOCUMENT. Nothing
// on this page may read as advice on registrability or infringement — that is
// regulated trademark agent work and Korporex is neither a law firm nor a
// registered agent. See the disclaimer, which says so plainly in each locale.
export const content: ServiceContentByLocale = {
  en: {
    title: "Canadian trademark search, ordered online",
    blocks: [
      {
        type: "p",
        parts: [
          "A trademark search compares a brand name against the Canadian trademarks database and lists the registered and pending marks closest to it, with the owner, status, filing date and goods and services for each citation. It is the check that tells you whether somebody already holds rights in the name you are about to put on a sign, a package or a website. Korporex runs the search through our Nuans membership and emails the report to you as a PDF within a few hours. If you also need to clear a corporate name for a filing, that is a different search: see our ",
          { text: "NUANS name search report", href: "/nuans" },
          ".",
        ],
      },
      { type: "h3", text: "Why a NUANS report is not a trademark search" },
      {
        type: "p",
        parts: [
          "These two reports answer different questions and are often confused. A NUANS report tells you whether a corporate name is clear enough to register with a corporate registry. A trademark search tells you whether using a name in the market would collide with someone else's registered or pending trademark. You can incorporate a name successfully and still be asked to stop using it, because incorporation and trademark rights are separate systems. Clearing a brand properly means looking at both.",
        ],
      },
      { type: "h3", text: "Who this service is for" },
      {
        type: "list",
        items: [
          "Lawyers and law clerks clearing a client's brand name before an incorporation, a rebrand or a launch.",
          "Founders choosing a business name who want to see existing marks before printing anything.",
          "Accountants and corporate service providers ordering searches on behalf of clients, several marks at a time.",
          "Anyone who received a NUANS report, saw a trademark citation on it, and wants the full picture on the trademarks side.",
        ],
      },
      { type: "h3", text: "What we search and what you receive" },
      {
        type: "p",
        parts: [
          "You can list up to 10 names in one order. For each one you give the proposed name and, optionally, its distinctive term, then pick which of the two reports you want: the Trademark and Company Name Inquiry ($49), which is a four-page trademark section plus two pages of corporate and business names, or the Trademark report ($79), which returns the 80 closest registered and pending marks. You can mix both in one order. We run a separate report for every name and deliver them together as one PDF, emailed to the address on the order, within a few hours of payment.",
        ],
      },
      { type: "h3", text: "How to enter your name" },
      {
        type: "list",
        items: [
          "Enter the proposed name as you intend to use or file it. The search is run on the name you give, so it should match what you plan to commit to.",
          "The distinctive term is the unique part of the name: in Maple Ridge Logistics Inc., it is Maple Ridge. It is what the database actually compares, and you can leave it blank for us to derive from the name.",
          "If the name has a common alternative spelling, add it as a second row. The database matches close variants, but a deliberate second report is cheap insurance on a name you will invest in.",
          "Pick the Trademark report when the trademark side is what matters and you want depth. Pick the Trademark and Company Name Inquiry when the name has to clear as a corporate name too.",
        ],
      },
      { type: "h3", text: "What this report does not do" },
      {
        type: "p",
        parts: [
          "The report is evidence, not advice. It does not say whether a mark is registrable, whether use would infringe, whether a citation is confusingly similar in law, or whether you should file an application. Those judgments are trademark agent work, regulated in Canada under the College of Patent Agents and Trademark Agents. Korporex produces the search; a lawyer or registered trademark agent reads it and advises you. If you want that advice alongside the report, we can connect you through our ",
          { text: "legal consultation", href: "/legal-consultation" },
          " service.",
        ],
      },
    ],
    faqTitle: "Trademark searches: common questions",
    disclaimer:
      "Korporex is not a law firm and is not a registered trademark agent. This page is general information about trademark search reports. Korporex does not advise on whether a mark is registrable, whether it infringes another mark, or whether an application should be filed. For advice on your specific situation, consult a lawyer or a registered trademark agent.",
    faq: [
      {
        q: "What is the difference between a trademark search and a NUANS report?",
        a: "A NUANS report checks whether a proposed corporate name is clear to register with a corporate registry, and is what Ontario, Alberta and New Brunswick require to incorporate a named corporation. A trademark search checks the Canadian trademarks database for registered and pending marks that are identical or similar to a brand name you intend to use in the market. Incorporating a name does not give you trademark rights in it, and a clean NUANS report does not mean the name is free of trademark conflicts.",
      },
      {
        q: "Does this search cover the whole of Canada?",
        a: "Yes. Canadian trademark registrations are federal, so a single search covers the entire country. The Trademark and Company Name Inquiry also adds corporate and registered business names across every Canadian jurisdiction.",
      },
      {
        q: "Does a clean search mean I can register the mark?",
        a: "No. A search shows what is already on the database; it does not predict how an examiner at the Canadian Intellectual Property Office would treat your application, and it does not rule out unregistered marks that carry common law rights through use. Korporex does not give an opinion either way. Have a lawyer or registered trademark agent review the report before you commit to a brand or file an application.",
      },
      {
        q: "Can you file my trademark application?",
        a: "No. Representing an applicant before the Canadian Intellectual Property Office is regulated trademark agent work, and Korporex is not a registered trademark agent. We produce the search report. A lawyer or trademark agent takes it from there.",
      },
      {
        q: "Can I search several names in one order?",
        a: "Yes. You can list up to 10 names in a single order, and each row picks its own report type, so one order can mix both. Each name is a separate report and is priced per name. All the results are delivered together in one PDF emailed to you.",
      },
      {
        q: "How long does it take?",
        a: "The report is emailed to you within a few hours of payment during business hours. Orders placed overnight or on a weekend are sent the next business morning.",
      },
      {
        q: "Does the report expire?",
        a: "The report has no formal expiry, but it is a snapshot of the database on the day it was run. New applications are filed daily, so a report used to justify a decision months later is out of date. Order a fresh search close to the point where you commit to the brand.",
      },
    ],
  },

  fr: {
    title: "Recherche de marques de commerce au Canada, commandée en ligne",
    blocks: [
      {
        type: "p",
        parts: [
          "Une recherche de marques compare un nom de marque à la base de données canadienne des marques de commerce et énumère les marques enregistrées et en instance les plus proches, avec le titulaire, le statut, la date de dépôt ainsi que les produits et services de chaque citation. C'est la vérification qui révèle si quelqu'un détient déjà des droits sur le nom que vous vous apprêtez à afficher sur une enseigne, un emballage ou un site Web. Korporex effectue la recherche grâce à son adhésion à Nuans et vous envoie le rapport en PDF par courriel en quelques heures. Si vous devez aussi faire vérifier une dénomination sociale en vue d'un dépôt, il s'agit d'une recherche différente : consultez notre ",
          { text: "rapport de recherche de dénomination NUANS", href: "/nuans" },
          ".",
        ],
      },
      { type: "h3", text: "Pourquoi un rapport NUANS n'est pas une recherche de marques" },
      {
        type: "p",
        parts: [
          "Ces deux rapports répondent à des questions différentes et sont souvent confondus. Un rapport NUANS indique si une dénomination sociale est suffisamment libre pour être enregistrée auprès d'un registre des sociétés. Une recherche de marques indique si l'emploi d'un nom sur le marché entrerait en conflit avec la marque enregistrée ou en instance d'un tiers. Vous pouvez constituer une société sous un nom donné et devoir tout de même cesser de l'employer, car la constitution en société et les droits de marque relèvent de deux systèmes distincts. Vérifier une marque correctement suppose d'examiner les deux.",
        ],
      },
      { type: "h3", text: "À qui s'adresse ce service" },
      {
        type: "list",
        items: [
          "Aux avocats et techniciens juridiques qui vérifient la marque d'un client avant une constitution, un changement d'image ou un lancement.",
          "Aux fondateurs qui choisissent un nom d'entreprise et veulent voir les marques existantes avant de faire imprimer quoi que ce soit.",
          "Aux comptables et fournisseurs de services aux sociétés qui commandent des recherches pour leurs clients, plusieurs marques à la fois.",
          "À quiconque a reçu un rapport NUANS, y a vu une citation de marque de commerce et souhaite un portrait complet du côté des marques.",
        ],
      },
      { type: "h3", text: "Ce que nous recherchons et ce que vous recevez" },
      {
        type: "p",
        parts: [
          "Vous pouvez inscrire jusqu'à 10 noms par commande. Pour chacun, vous indiquez le nom proposé et, facultativement, son élément distinctif, puis vous choisissez lequel des deux rapports vous voulez : la recherche Marque et dénomination sociale (49 $), soit une section de quatre pages sur les marques plus deux pages de dénominations sociales et de noms commerciaux, ou le rapport Marque (79 $), qui renvoie les 80 marques enregistrées et en instance les plus proches. Vous pouvez combiner les deux dans une même commande. Nous produisons un rapport distinct pour chaque nom et les livrons ensemble dans un seul PDF, envoyé à l'adresse indiquée dans les quelques heures suivant le paiement.",
        ],
      },
      { type: "h3", text: "Comment inscrire votre nom" },
      {
        type: "list",
        items: [
          "Inscrivez le nom proposé tel que vous comptez l'employer ou le déposer. La recherche porte sur le nom fourni; il doit donc correspondre à ce que vous entendez retenir.",
          "L'élément distinctif est la partie unique du nom : dans Logistique Maple Ridge Inc., c'est Maple Ridge. C'est ce que la base de données compare réellement, et vous pouvez le laisser vide pour que nous le déduisions du nom.",
          "Si le nom possède une variante orthographique courante, ajoutez-la sur une seconde ligne. La base de données repère les variantes proches, mais un second rapport délibéré est une assurance peu coûteuse pour un nom dans lequel vous investirez.",
          "Choisissez le rapport Marque lorsque c'est le volet des marques qui compte et que vous voulez de la profondeur. Choisissez la recherche Marque et dénomination sociale lorsque le nom doit aussi être libre comme dénomination sociale.",
        ],
      },
      { type: "h3", text: "Ce que ce rapport ne fait pas" },
      {
        type: "p",
        parts: [
          "Le rapport est un élément de preuve, non un avis. Il n'indique pas si une marque est enregistrable, si son emploi constituerait une contrefaçon, si une citation crée de la confusion au sens de la loi, ni si vous devriez déposer une demande. Ces appréciations relèvent du travail d'agent de marques, réglementé au Canada par le Collège des agents de brevets et des agents de marques de commerce. Korporex produit la recherche; un avocat ou un agent de marques inscrit la lit et vous conseille. Si vous souhaitez obtenir cet avis en même temps que le rapport, nous pouvons vous mettre en relation grâce à notre service de ",
          { text: "consultation juridique", href: "/legal-consultation" },
          ".",
        ],
      },
    ],
    faqTitle: "Recherches de marques : questions fréquentes",
    disclaimer:
      "Korporex n'est pas un cabinet d'avocats et n'est pas un agent de marques de commerce inscrit. Cette page présente de l'information générale sur les rapports de recherche de marques. Korporex ne se prononce pas sur l'enregistrabilité d'une marque, sur une éventuelle contrefaçon, ni sur l'opportunité de déposer une demande. Pour un avis adapté à votre situation, consultez un avocat ou un agent de marques inscrit.",
    faq: [
      {
        q: "Quelle est la différence entre une recherche de marques et un rapport NUANS?",
        a: "Un rapport NUANS vérifie si une dénomination sociale proposée peut être enregistrée auprès d'un registre des sociétés; c'est ce que l'Ontario, l'Alberta et le Nouveau-Brunswick exigent pour constituer une société nominative. Une recherche de marques interroge la base de données canadienne des marques pour repérer les marques enregistrées et en instance identiques ou semblables à un nom de marque que vous comptez employer sur le marché. Constituer une société sous un nom ne vous confère pas de droits de marque sur celui-ci, et un rapport NUANS sans conflit ne signifie pas que le nom est libre de tout conflit de marque.",
      },
      {
        q: "Cette recherche couvre-t-elle tout le Canada?",
        a: "Oui. Les enregistrements de marques canadiennes sont fédéraux, de sorte qu'une seule recherche couvre tout le pays. La recherche Marque et dénomination sociale ajoute les dénominations sociales et les noms commerciaux enregistrés dans tous les territoires canadiens.",
      },
      {
        q: "Une recherche sans conflit signifie-t-elle que je peux enregistrer la marque?",
        a: "Non. Une recherche montre ce qui figure déjà dans la base de données; elle ne prédit pas le traitement qu'un examinateur de l'Office de la propriété intellectuelle du Canada réserverait à votre demande, et elle n'écarte pas les marques non enregistrées qui bénéficient de droits de common law par l'emploi. Korporex ne donne d'avis dans aucun sens. Faites examiner le rapport par un avocat ou un agent de marques inscrit avant de vous engager envers une marque ou de déposer une demande.",
      },
      {
        q: "Pouvez-vous déposer ma demande d'enregistrement de marque?",
        a: "Non. Représenter un demandeur devant l'Office de la propriété intellectuelle du Canada relève du travail réglementé d'agent de marques, et Korporex n'est pas un agent de marques inscrit. Nous produisons le rapport de recherche. Un avocat ou un agent de marques prend ensuite le relais.",
      },
      {
        q: "Puis-je rechercher plusieurs noms dans une même commande?",
        a: "Oui. Vous pouvez inscrire jusqu'à 10 noms par commande, et chaque ligne choisit son type de rapport, de sorte qu'une commande peut combiner les deux. Chaque nom fait l'objet d'un rapport distinct et est facturé au nom. Tous les résultats vous parviennent ensemble dans un seul PDF.",
      },
      {
        q: "Combien de temps cela prend-il?",
        a: "Le rapport vous est envoyé par courriel dans les quelques heures suivant le paiement, pendant les heures d'ouverture. Les commandes passées la nuit ou la fin de semaine sont envoyées le matin ouvrable suivant.",
      },
      {
        q: "Le rapport expire-t-il?",
        a: "Le rapport n'a pas d'échéance officielle, mais il constitue un instantané de la base de données au jour de son exécution. De nouvelles demandes sont déposées chaque jour, de sorte qu'un rapport invoqué des mois plus tard n'est plus à jour. Commandez une recherche récente au moment où vous vous engagez envers la marque.",
      },
    ],
  },

  es: {
    title: "Búsqueda de marcas en Canadá, solicitada en línea",
    blocks: [
      {
        type: "p",
        parts: [
          "Una búsqueda de marcas compara un nombre comercial con la base de datos canadiense de marcas y enumera las marcas registradas y en trámite más cercanas, con el titular, el estado, la fecha de presentación y los productos y servicios de cada cita. Es la comprobación que revela si alguien ya tiene derechos sobre el nombre que está a punto de poner en un rótulo, un envase o un sitio web. Korporex realiza la búsqueda mediante su membresía de Nuans y le envía el informe en PDF por correo electrónico en pocas horas. Si además necesita verificar un nombre societario para una presentación, esa es una búsqueda distinta: consulte nuestro ",
          { text: "informe de búsqueda de nombre NUANS", href: "/nuans" },
          ".",
        ],
      },
      { type: "h3", text: "Por qué un informe NUANS no es una búsqueda de marcas" },
      {
        type: "p",
        parts: [
          "Estos dos informes responden a preguntas distintas y a menudo se confunden. Un informe NUANS indica si un nombre societario está suficientemente libre para registrarse ante un registro mercantil. Una búsqueda de marcas indica si usar un nombre en el mercado chocaría con la marca registrada o en trámite de un tercero. Puede constituir una sociedad con un nombre y aun así verse obligado a dejar de usarlo, porque la constitución societaria y los derechos de marca son sistemas separados. Verificar una marca correctamente implica mirar ambos.",
        ],
      },
      { type: "h3", text: "Para quién es este servicio" },
      {
        type: "list",
        items: [
          "Abogados y asistentes jurídicos que verifican la marca de un cliente antes de una constitución, un cambio de imagen o un lanzamiento.",
          "Fundadores que eligen un nombre comercial y quieren ver las marcas existentes antes de imprimir nada.",
          "Contadores y proveedores de servicios societarios que solicitan búsquedas para sus clientes, varias marcas a la vez.",
          "Cualquiera que haya recibido un informe NUANS, haya visto en él una cita de marca y quiera el panorama completo del lado de las marcas.",
        ],
      },
      { type: "h3", text: "Qué buscamos y qué recibe" },
      {
        type: "p",
        parts: [
          "Puede indicar hasta 10 nombres en un pedido. Para cada uno facilita el nombre propuesto y, opcionalmente, su elemento distintivo, y elige cuál de los dos informes quiere: la consulta de Marca y nombre societario (49 $), que son cuatro páginas sobre marcas más dos páginas de nombres societarios y comerciales, o el informe de Marca (79 $), que devuelve las 80 marcas registradas y en trámite más cercanas. Puede combinar ambos en un pedido. Elaboramos un informe independiente para cada nombre y los entregamos juntos en un solo PDF, enviado a la dirección del pedido en pocas horas tras el pago.",
        ],
      },
      { type: "h3", text: "Cómo escribir su nombre" },
      {
        type: "list",
        items: [
          "Escriba el nombre propuesto tal como piensa usarlo o presentarlo. La búsqueda se realiza sobre el nombre facilitado, así que debe coincidir con lo que piensa adoptar.",
          "El elemento distintivo es la parte única del nombre: en Maple Ridge Logistics Inc. es Maple Ridge. Es lo que la base de datos compara realmente, y puede dejarlo en blanco para que lo deduzcamos del nombre.",
          "Si el nombre tiene una variante ortográfica habitual, añádala en una segunda fila. La base de datos detecta variantes cercanas, pero un segundo informe deliberado es un seguro barato para un nombre en el que va a invertir.",
          "Elija el informe de Marca cuando lo que importa es el lado de las marcas y quiere profundidad. Elija la consulta de Marca y nombre societario cuando el nombre también deba quedar libre como nombre societario.",
        ],
      },
      { type: "h3", text: "Qué no hace este informe" },
      {
        type: "p",
        parts: [
          "El informe es evidencia, no asesoramiento. No indica si una marca es registrable, si su uso constituiría infracción, si una cita es confusamente similar en derecho, ni si debería presentar una solicitud. Esos juicios son trabajo de agente de marcas, regulado en Canadá por el Colegio de Agentes de Patentes y Agentes de Marcas. Korporex produce la búsqueda; un abogado o agente de marcas inscrito la lee y le asesora. Si desea ese asesoramiento junto con el informe, podemos ponerle en contacto mediante nuestro servicio de ",
          { text: "consulta legal", href: "/legal-consultation" },
          ".",
        ],
      },
    ],
    faqTitle: "Búsquedas de marcas: preguntas frecuentes",
    disclaimer:
      "Korporex no es un despacho de abogados ni un agente de marcas inscrito. Esta página ofrece información general sobre informes de búsqueda de marcas. Korporex no asesora sobre si una marca es registrable, si infringe otra marca, o si debe presentarse una solicitud. Para asesoramiento sobre su situación concreta, consulte a un abogado o a un agente de marcas inscrito.",
    faq: [
      {
        q: "¿Cuál es la diferencia entre una búsqueda de marcas y un informe NUANS?",
        a: "Un informe NUANS comprueba si un nombre societario propuesto está libre para registrarse ante un registro mercantil, y es lo que Ontario, Alberta y Nuevo Brunswick exigen para constituir una sociedad con nombre. Una búsqueda de marcas consulta la base de datos canadiense de marcas en busca de marcas registradas y en trámite idénticas o similares a un nombre comercial que piensa usar en el mercado. Constituir una sociedad con un nombre no le otorga derechos de marca sobre él, y un informe NUANS sin conflictos no significa que el nombre esté libre de conflictos de marca.",
      },
      {
        q: "¿Esta búsqueda cubre todo Canadá?",
        a: "Sí. Los registros de marcas canadienses son federales, por lo que una sola búsqueda cubre todo el país. La consulta de Marca y nombre societario añade los nombres societarios y comerciales registrados en todas las jurisdicciones canadienses.",
      },
      {
        q: "¿Una búsqueda sin conflictos significa que puedo registrar la marca?",
        a: "No. Una búsqueda muestra lo que ya figura en la base de datos; no predice cómo trataría su solicitud un examinador de la Oficina de Propiedad Intelectual de Canadá, y no descarta marcas no registradas que tengan derechos de common law por el uso. Korporex no emite opinión en ningún sentido. Haga revisar el informe por un abogado o agente de marcas inscrito antes de comprometerse con una marca o presentar una solicitud.",
      },
      {
        q: "¿Pueden presentar mi solicitud de marca?",
        a: "No. Representar a un solicitante ante la Oficina de Propiedad Intelectual de Canadá es trabajo regulado de agente de marcas, y Korporex no es un agente de marcas inscrito. Nosotros producimos el informe de búsqueda. Un abogado o agente de marcas continúa desde ahí.",
      },
      {
        q: "¿Puedo buscar varios nombres en un pedido?",
        a: "Sí. Puede indicar hasta 10 nombres en un solo pedido, y cada fila elige su propio tipo de informe, así que un pedido puede combinar ambos. Cada nombre es un informe independiente y se cobra por nombre. Todos los resultados se entregan juntos en un solo PDF enviado por correo.",
      },
      {
        q: "¿Cuánto tarda?",
        a: "El informe se envía por correo en pocas horas tras el pago, durante el horario laboral. Los pedidos realizados de noche o en fin de semana se envían la mañana hábil siguiente.",
      },
      {
        q: "¿Caduca el informe?",
        a: "El informe no tiene caducidad formal, pero es una instantánea de la base de datos el día en que se ejecutó. Cada día se presentan nuevas solicitudes, así que un informe invocado meses después está desactualizado. Pida una búsqueda reciente en el momento en que se comprometa con la marca.",
      },
    ],
  },
};
