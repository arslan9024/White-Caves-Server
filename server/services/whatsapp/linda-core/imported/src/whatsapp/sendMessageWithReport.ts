export async function sendMessageWithReport(validatedContact: any, WhatsAppBotClient: any, message: any) {
let result: Record<string, any>={}, SendReport;
    console.log(`
    The validated contact for the message is ${parseInt(validatedContact)}.
    // The message is here${message}.
    The sender is down
    `);

    try {
        SendReport = await WhatsAppBotClient.sendMessage(validatedContact, message);

    } catch (error: any) {
        console.log(error);
    }
    // console.log("The sender is---",WhatsAppBotClient)
    return result={
        from:WhatsAppBotClient.authStrategy.clientId,
        to: validatedContact,
        SendReport
    };
}