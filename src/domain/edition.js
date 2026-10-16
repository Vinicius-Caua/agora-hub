/** A edição da manhã sai quando passou do horário e ainda não saiu hoje. */
export const isEditionDue = ({ date, time }, { editionTime, editionDate }) => time >= editionTime && editionDate !== date;
