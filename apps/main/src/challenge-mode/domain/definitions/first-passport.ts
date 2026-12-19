import type { Challenge } from "../challenge";
import { LIGHT_MEANS_OF_TRANSPORT_TEMPLATE_IDS } from "./light-means-of-transport";

/** Your first passport: from the prepared Organization's Passports list to the label's code. */
export const firstPassport: Challenge = {
  id: "first-passport",
  title: { en: "Your first passport", de: "Ihr erster Produktpass" },
  brief: {
    en: "You work at Nordrad Mobility GmbH, an e-bike maker in Dresden. From 18 February 2027, every e-bike battery sold in the EU needs a battery passport. Nordrad has already set up open-dpp. Your job today is the passport for Nordrad's new e-bike battery.",
    de: "Sie arbeiten bei der Nordrad Mobility GmbH, einem E-Bike-Hersteller in Dresden. Ab dem 18. Februar 2027 braucht jeder in der EU verkaufte E-Bike-Akku einen Batteriepass. Nordrad hat open-dpp bereits eingerichtet. Ihre Aufgabe heute ist der Produktpass für den neuen E-Bike-Akku von Nordrad.",
  },
  start: {
    kind: "prepared-organization",
    organizationName: "Nordrad Mobility",
    requiredTemplateGlobalAssetIds: LIGHT_MEANS_OF_TRANSPORT_TEMPLATE_IDS,
  },
  tasks: [
    {
      id: "passport",
      goal: {
        en: "Start a passport for Nordrad's new e-bike battery.",
        de: "Legen Sie einen Produktpass für den neuen E-Bike-Akku von Nordrad an.",
      },
      completion: {
        by: "condition",
        condition: {
          kind: "passport-created",
          templateGlobalAssetIds: LIGHT_MEANS_OF_TRANSPORT_TEMPLATE_IDS,
        },
      },
      asksForRating: true,
    },
    {
      id: "model-and-mass",
      goal: {
        en: "Record that the new battery is model NR-E36-17 and weighs 2.9 kg.",
        de: "Halten Sie fest, dass der neue Akku das Modell NR-E36-17 ist und 2,9 kg wiegt.",
      },
      completion: {
        by: "condition",
        condition: {
          kind: "passport-values",
          templateGlobalAssetIds: LIGHT_MEANS_OF_TRANSPORT_TEMPLATE_IDS,
          values: [
            {
              type: "text",
              path: ["identifiersAndProductData", "batteryModelIdentifier"],
              equals: "NR-E36-17",
            },
            {
              type: "mass",
              path: ["identifiersAndProductData", "batteryMass"],
              kilograms: 2.9,
            },
          ],
        },
      },
      asksForRating: true,
    },
    {
      id: "visible-to-everyone",
      goal: {
        en: "Make the passport visible to everyone, not only to your organization.",
        de: "Machen Sie den Produktpass für alle sichtbar, nicht nur für Ihre Organisation.",
      },
      completion: {
        by: "condition",
        condition: {
          kind: "passport-published",
          templateGlobalAssetIds: LIGHT_MEANS_OF_TRANSPORT_TEMPLATE_IDS,
        },
      },
      asksForRating: true,
    },
    {
      // Looking leaves no state behind, so the Participant marks this one done
      id: "customer-view",
      goal: {
        en: "Look at the passport the way a customer sees it after scanning the battery.",
        de: "Sehen Sie sich den Produktpass so an, wie ihn Kundinnen und Kunden nach dem Scannen des Akkus sehen.",
      },
      completion: { by: "participant" },
      asksForRating: true,
    },
    {
      id: "label-code",
      goal: {
        en: "Get the file of the code your print shop will put on the battery's label.",
        de: "Besorgen Sie die Datei mit dem Code, den Ihre Druckerei auf das Etikett des Akkus druckt.",
      },
      completion: {
        by: "condition",
        condition: {
          kind: "data-carrier-downloaded",
          templateGlobalAssetIds: LIGHT_MEANS_OF_TRANSPORT_TEMPLATE_IDS,
        },
      },
      asksForRating: true,
    },
  ],
};
