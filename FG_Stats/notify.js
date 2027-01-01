async function versionNotifications(newVers) {
    if (newVers.length === 0) {
     console.log("Discord notification function triggered but no new versions were found." )
        return
    }
    const versString = newVers.join("\n")
    try{
    const response = await fetch(process.env.DISCORD_WEBHOOK_URL,{
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            content: "New T8 Game Version(s) added:\n" + versString
        })})
        if(!response.ok){
        console.error('Discord recieved request and request rejected:', response.status, await response.text())
    } else{ console.log('Discord notifications sent successfully.')}
}
        catch(err) {
        console.error(`error reaching Discord's servers`, err)
        throw(err)
        }
    };


async function charaNotifications(newChars) {
    if (newChars.length === 0) {
        console.log("Discord notification function triggered but no new characters were found." )
        return
    }
    const charaString = new Chars.join("\n")
    try{
        const response = await fetch(process.env.DISCORD_WEBHOOK_URL, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                content: "New T8 Character(s) added:\n" + charaString
            })
        })
        if(!response.ok)(
            console.error(`Discord recieved request and request rejected:`, response.status, await response.text())
        ) 
        else {console.log(`Discord notification(s) sent successfully.`)};
    }
        catch(err) {
            console.error(`error reaching Discord's servers`, err)
            throw(err)
        }
};


    module.exports = { versionNotifications };

    ///        res.status(500).json({error: err.message});
