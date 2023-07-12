/* Powered by PHB */

const { app, BrowserWindow, ipcMain } = require('electron')
const path = require('path')
let cloudflareScraper
const axios = require("axios");
const parseString = require('xml2js').parseString;
const userData = app.getPath('userData');
const { readFileSync, readFile, writeFile, existsSync, createWriteStream, mkdir, appendFile, copyFile } = require('fs');
const mysql = require("mysql");
const { load } = require('cheerio');
const date = new Date();
const logFile = path.join(userData, "logs", `LOG-${date.getDay()}-${date.getMonth()}-${date.getFullYear()}.txt`);
const defaultConfig = { debug: false, max_items_per_page: 200, get_from: "xml", download_swf: true, download_nitro: false, download_icon: true, url: { furnidata_xml: "https://www.habbo.com/gamedata/furnidata_xml/1", furnidata_json: "", swf: "https://images.habbo.com/dcr/hof_furni/%revision%/%classname%.swf", nitro: "", icon: "https://images.habbogroup.com/dcr/hof_furni/%revision%/%classname%_icon.png" }, path: { furnidata_xml: "C:/xampp/htdocs/hubbiz.biz/public/swf/gamedata/furnidata.xml", furnidata_json: "", swf: "C:/xampp/htdocs/hubbiz.biz/public/swf/dcr/hof_furni/", nitro: "", icon: "C:/xampp/htdocs/hubbiz.biz/public/swf/dcr/hof_furni/" }, mysql: { host: "localhost", port: "3306", user: "root", pass: "", database: "arcturus" }, sql: { catalog_pages: "INSERT INTO `catalog_pages` (`parent_id`, `caption`) VALUES (:parentid, :caption);", catalog_items: "INSERT INTO `catalog_items` (`item_ids`, `page_id`, `catalog_name`) VALUES (:itemid, :pageid, :name);", items_base: "INSERT INTO `items_base` (`sprite_id`, `public_name`, `item_name`, `type`, `width`, `length`, `allow_stack`, `allow_sit`, `allow_lay`) VALUES ('0', :name, :classname, :type, :x, :y, :allow_stack, :allow_sit, :allow_lay);", sprite_id: "UPDATE items_base SET sprite_id = :id WHERE id = :id" } };

var furnitureData = furnidataJson = configuration = {};

console.log(`${path.join(userData, 'configuration.json')}`)

/* Settings */
if (!existsSync(path.join(userData, 'configuration.json'))) {
    configuration = defaultConfig
    log(`Creating default configuration file in ${path.join(userData, 'configuration.json')}`);
    writeFile(path.join(userData, 'configuration.json'), JSON.stringify(defaultConfig, null, '\t'), function (error) { if (error) { throw error; } });
} else {
    try {
        configuration = require(path.join(userData, 'configuration.json'))
    } catch (e) {
        configuration = defaultConfig
        log(`Creating default configuration file in ${path.join(userData, 'configuration.json')} because your file is corrupted.`);
        writeFile(path.join(userData, 'configuration.json'), JSON.stringify(defaultConfig, null, '\t'), function (error) { if (error) { throw error; } });
    }
}

var maxItemsPerPage = parseInt(configuration.max_items_per_page);
var win, mysqlConnection, pageId = minIndexRoom = minIndexWall = 0, maxIndexRoom = maxIndexWall = maxItemsPerPage;

ipcMain.on("resetSettings", (e) => {
    log(`Creating default configuration file in ${path.join(userData, 'configuration.json')}`);
    writeFile(path.join(userData, 'configuration.json'), JSON.stringify(defaultConfig, null, '\t'), function (error) { if (error) { throw error; } });
    e.reply("setSettings", defaultConfig);
});



(async () => {
    cloudflareScraper = await import("cloudflare-scraper");
})();

async function loadUrlCFScraper(url) {
    try {
        const response = await cloudflareScraper.default.get(url, {
            timeout: {
                lookup: 10000,
                connect: 5000,
                secureConnect: 5000,
                socket: 100000,
                send: 1000000,
                response: 1000000
            }
        });
        return response.body;
    } catch (error) {
        console.log("Cloudflare Scraper", error);
        return false;
    }
}

ipcMain.on("getSettings", (e) => {
    e.reply("setSettings", configuration);
});

ipcMain.on("saveSettings", (e, settings) => {
    writeFile(path.join(userData, 'configuration.json'), JSON.stringify(settings, null, '\t'), function (error) { if (error) { throw error; } });
    configuration = settings;
});

/* Log's */
if (!existsSync(path.join(userData, 'logs'))) {

    mkdir(path.join(userData, 'logs'), function (err) {
        if (err) {
            throw err;
        }
    });

    writeFile(logFile, "", function (error) { if (error) { throw error; } });
}

function log(message) {
    console.log(`[LOG] => ${message}`);
    if (win) win.send("showToast", message);
    if (existsSync(logFile)) {
        appendFile(logFile, `\n${new Date().toLocaleString()}  =>  ${message}`, function (err) {
            if (err) {
                throw err;
            }
        });
    } else {
        writeFile(logFile, `${new Date().toLocaleString()}  =>  ${message}`, function (err) {
            if (err) {
                throw err;
            }
        });
    }
}

log("Program started!");

ipcMain.on("getLogs", (e) => {
    if (existsSync(logFile)) {
        readFile(logFile, { encoding: 'utf8' }, function (err, data) {
            if (err) {
                throw err;
            }
            e.reply("loadLogs", data);
        });
    }
});

ipcMain.on("clearLogs", (e) => {
    writeFile(logFile, "", function (err) {
        if (err) {
            throw err;
        }
    });
});

/* Electron */
function createWindow() {
    win = new BrowserWindow({
        width: 900,
        height: 700,
        webPreferences: {
            plugins: true,
            nodeIntegration: true,
            contextIsolation: false,
            enableRemoteModule: true,
        },
    })
    win.setMenu(null);
    win.loadFile(path.join(__dirname, 'gui', "index.html"));
    if (configuration.debug) {
        win.openDevTools();
    }
}

app.whenReady().then(() => {
    createWindow()
    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    })
})

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
})

/* Webservice */
const webservice = axios.create({
    //headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': configuration.app.userAgent },
    httpsAgent: new require('https').Agent({ rejectUnauthorized: false })
});

/* Get furnidata */
async function loadFurnidata() {

    if (configuration.get_from == "xml") {
        log(`Loading xml furnidata from ${configuration.url.furnidata_xml}`);
        const get = await webservice.get(configuration.url.furnidata_xml).catch(function (error) {
            win.send("error", `Error loading furnidata.xml`, error.message);
            win.send("setLoadedError");
            return;
        });
        if (get.status != 200 && get.status != 201) {
            log(`HTTP Error ${get.status} while loading furnidata.xml`);
            win.send("error", `HTTP Error ${get.status} while loading furnidata.xml`, `Check the furnidata.xml url`);
            return false;
        }
        parseString(get.data, { mergeAttrs: true }, function (err, result) {
            if (err) {
                log(`Error parsing furnidata.xml => ${err}`);
                win.send("error", `Error while furnidata.xml parse.`, `${e}`);
            }
            furnidataJson.roomitemtypes = result.furnidata.roomitemtypes[0];
            furnidataJson.wallitemtypes = result.furnidata.wallitemtypes[0];
        });
    } else {
        log(`Loading json furnidata from ${configuration.url.furnidata_json}`);

        let furnijsonerror = false;
        const get = await webservice.get(configuration.url.furnidata_json).catch(function (error) {
            //win.send("error", `Error loading furnidata.json`, error.message);
            //win.send("setLoadedError");
            furnijsonerror = true;
        });

        /*if (get.status != 200 && get.status != 201) {
            log(`HTTP Error ${get.status} while loading furnidata.xml`);
            win.send("error", `HTTP Error ${get.status} while loading furnidata.xml`, `Check the furnidata.xml url`);
            return false;
        }*/

        if (!furnijsonerror) furnidataJson = get.data;


        if (furnijsonerror) {

            console.log("Error getting furnidata.json, trying to load it from the new method...")

            let newMethodScrap = await loadUrlCFScraper(configuration.url.furnidata_json);

            if (!newMethodScrap) {
                win.send("error", `Error loading furnidata.json`);
                win.send("setLoadedError");
                return false;
            }

            furnidataJson = JSON.parse(newMethodScrap);
        }
    }
    win.send("setRoomPagesAmount", Math.ceil(furnidataJson.roomitemtypes.furnitype.length / maxItemsPerPage));
    win.send("setWallPagesAmount", Math.ceil(furnidataJson.wallitemtypes.furnitype.length / maxItemsPerPage));
    log(`Loaded ${furnidataJson.roomitemtypes.furnitype.length} room items and ${furnidataJson.wallitemtypes.furnitype.length} wall items`);
    await loadItems(furnidataJson.roomitemtypes, 0, maxIndexRoom, "addRoomItem", "");
    await loadItems(furnidataJson.wallitemtypes, 0, maxIndexRoom, "addWallItem", "");
    win.send("setLoaded");
}

/* Load items */
ipcMain.on("loadItems", async (e, page, filter) => {
    if (filter.length == 0) {
        if (page == "room") {
            await loadItems(furnidataJson.roomitemtypes, 0, maxItemsPerPage, "addRoomItem", "");
            win.send("setRoomPagesAmount", Math.ceil(furnidataJson.roomitemtypes.furnitype.length / maxItemsPerPage));
        } else {
            await loadItems(furnidataJson.wallitemtypes, 0, maxItemsPerPage, "addWallItem", "");
            win.send("setWallPagesAmount", Math.ceil(furnidataJson.wallitemtypes.furnitype.length / maxItemsPerPage));
        }
    } else {
        if (page == "room") {
            await loadItems(furnidataJson.roomitemtypes, 0, maxItemsPerPage, "addRoomItem", filter);
            win.send("setRoomPagesAmount", Math.ceil(getItemsWithFilter(furnidataJson.roomitemtypes, filter).length / maxItemsPerPage));
        } else {
            await loadItems(furnidataJson.wallitemtypes, 0, maxItemsPerPage, "addWallItem", filter);
            win.send("setWallPagesAmount", Math.ceil(getItemsWithFilter(furnidataJson.wallitemtypes, filter).length / maxItemsPerPage));
        }
    }
});

async function loadItems(furnitypes, index_start, index_stop, callname, filter) {
    if (filter.length == 0) {
        if (index_stop > furnitypes.furnitype.length)
            index_stop = furnitypes.furnitype.length;
        for (var i = index_start; i < index_stop; i++) {
            if (furnitypes.furnitype[i]) {
                await win.send(callname, furnitypes.furnitype[i]);
            }
        }
    } else {
        var items = getItemsWithFilter(furnitypes, filter);
        for (var i = index_start; i < index_stop; i++) {
            if (items[i]) {
                await win.send(callname, items[i]);
            }
        }
    }
}

function getItemsWithFilter(furnitypes, filter) {
    var items = [];
    for (var i = 0; i < furnitypes.furnitype.length; i++) {
        if (String(furnitypes.furnitype[i].classname).toLowerCase().includes(String(filter).toLowerCase())) {
            items.push(furnitypes.furnitype[i]);
        }
    }
    return items;
}

ipcMain.on("getFurnis", (e) => {
    loadFurnidata();
});

/* Pages System */
ipcMain.on("getNextPage", (e, type, filter) => {
    if (type == "room") {
        minIndexRoom = maxIndexRoom;
        maxIndexRoom = maxIndexRoom + maxItemsPerPage;
        if (minIndexRoom < 0)
            minIndexRoom = 0;
        loadItems(furnidataJson.roomitemtypes, minIndexRoom, maxIndexRoom, "addRoomItem", filter);
    } else {
        minIndexWall = maxIndexWall;
        maxIndexWall = maxIndexWall + maxItemsPerPage;
        if (minIndexWall < 0)
            minIndexWall = 0;
        loadItems(furnidataJson.wallitemtypes, minIndexWall, maxIndexWall, "addWallItem", filter);
    }
});

ipcMain.on("getReturnPage", (e, type, filter) => {
    if (type == "room") {
        maxIndexRoom = minIndexRoom;
        minIndexRoom = minIndexRoom - maxItemsPerPage;
        if (minIndexRoom < 0)
            minIndexRoom = 0;
        if (maxIndexRoom < maxItemsPerPage)
            maxIndexRoom = maxItemsPerPage;
        loadItems(furnidataJson.roomitemtypes, minIndexRoom, maxIndexRoom, "addRoomItem", filter);
    } else {
        maxIndexWall = minIndexWall;
        minIndexWall = minIndexWall - maxItemsPerPage;
        if (minIndexWall < 0)
            minIndexWall = 0;
        if (maxIndexWall < maxItemsPerPage)
            maxIndexWall = maxItemsPerPage;
        loadItems(furnidataJson.wallitemtypes, minIndexWall, maxIndexWall, "addWallItem", filter);
    }
});

/* MySQL Connection */
function openMySQLConnection() {
    if (mysqlConnection) return;
    mysqlConnection = mysql.createConnection({
        host: configuration.mysql.host,
        port: configuration.mysql.port,
        user: configuration.mysql.user,
        database: configuration.mysql.database,
        password: configuration.mysql.pass
    });

    mysqlConnection.connect(function (err) {
        if (err) {
            win.send("error", "MySQL Error!", err);
            mysqlConnection = false;
        } else {
            mysqlConnection.config.queryFormat = function (query, values) {
                if (!values) return query;
                return query.replace(/\:(\w+)/g, function (txt, key) {
                    if (values.hasOwnProperty(key)) {
                        return this.escape(values[key]);
                    }
                    return txt;
                }.bind(this));
            };
            var nodisconnect = setInterval(() => {
                mysqlConnection.query("SELECT 1+1", function (error) {
                    if (error) {
                        win.send("error", "MySQL Error!", error);
                        clearInterval(nodisconnect);
                    }
                });
            }, 1000);
        }
    });
}

ipcMain.on("getCatalogPages", (e) => {
    openMySQLConnection();
    if (!mysqlConnection) return;
    mysqlConnection.query("SELECT * FROM catalog_pages", function (error, results) {
        if (error) {
            win.send("error", "MySQL Error!", error);
            return;
        }
        e.reply("setCatalogPages", results);
    });
});

ipcMain.on("startImport", async (e, cart, location, pagename, selectedpage) => {
    pageId = 0;
    openMySQLConnection();
    if (!mysqlConnection) return;
    win.send("startingImport");
    /// furnidata check
    if ((String(configuration.path.furnidata_json).length == 0) && String(configuration.path.furnidata_xml).length == 0) {
        win.send("error", "No furnidata found", "You need put the path of your furnidata in settings.");
        return;
    }

    /// read furnidata.json
    if (String(configuration.path.furnidata_json).length > 0) {
        if (existsSync(configuration.path.furnidata_json)) {
            log(`Reading furnidata.json => ${String(configuration.path.furnidata_json)}`);
            furnitureData = require(configuration.path.furnidata_json);
        } else {
            win.send("error", "Furnidata.json not exists!", "The specified furnidata.json not exists!");
            return;
        }
        /// create a backup file
        copyFile(String(configuration.path.furnidata_json), `${String(configuration.path.furnidata_json)}_backup_${Date.now()}`, (err) => {
            if (err) throw err;
        });
    }

    /// read furnidata.xml
    if (String(configuration.path.furnidata_xml).length > 0) {

        if (!existsSync(String(configuration.path.furnidata_xml))) {
            win.send("error", "Furnidata.xml not exists!", "The specified furnidata.xml not exists!");
            return;
        }

        const cheerio = require('cheerio');
        var resultJson = await new Promise(resolve => {
            log(`Reading furnidata.xml => ${String(configuration.path.furnidata_xml)}`);
            readFile(String(configuration.path.furnidata_xml), (err, data) => {
                log(`Parsing furnidata.xml`)
                if (err) {
                    win.send("error", "Invalid furnidata.xml!", `Error parser furnidata.xml => ${err}`);
                    log(`Error parser furnidata.xml => ${err}`);
                    throw err;
                }
                resolve(data);
            });
        });

        var $furnidata = cheerio.load(resultJson, {
            xmlMode: true
        })

        /// create a backup file
        copyFile(String(configuration.path.furnidata_xml), `${String(configuration.path.furnidata_xml)}_backup_${Date.now()}`, (err) => {
            if (err) throw err;
        });

    }

    /// Download furnis
    for (l = 0; l < 2; l++) {
        if (l == 0)
            items = cart.room;
        else
            items = cart.wall;

        for (i = 0; i < items.length; i++) {

            if (configuration.download_swf) {
                e.reply("setImportingAction", "Downloading .swf", items[i].classname, `${i + 1} for ${items.length}`, items[i].classname, items[i].revision);
                /// SWF
                console.log(`Downloading swf ${String(configuration.url.swf).replace("%classname%", String(items[i].classname).split("*")[0]).replace("%revision%", items[i].revision)} => ${path.join(configuration.path.swf, String(items[i].classname).split("*")[0] + ".swf")}`)
                log(`Downloading ${String(items[i].classname).split("*")[0]}.swf`);
                await axios({
                    method: "get",
                    url: String(configuration.url.swf).replace("%classname%", String(items[i].classname).split("*")[0]).replace("%revision%", items[i].revision),
                    responseType: "stream"
                }).then(function (response) {
                    response.data.pipe(createWriteStream(path.join(configuration.path.swf, String(items[i].classname).split("*")[0] + ".swf")));
                }).catch(
                    function (error) {
                        log(`Download error: ${error}`);
                    }
                );
            }

            if (configuration.download_nitro) {
                e.reply("setImportingAction", "Downloading .nitro", items[i].classname, `${i + 1} for ${items.length}`, items[i].classname, items[i].revision);
                /// NITRO
                console.log(`Downloading nitro ${String(configuration.url.nitro).replace("%classname%", String(items[i].classname).split("*")[0]).replace("%revision%", items[i].revision)} => ${path.join(configuration.path.swf, String(items[i].classname).split("*")[0] + ".swf")}`)
                log(`Downloading ${String(items[i].classname).split("*")[0]}.nitro`);
                await axios({
                    method: "get",
                    url: String(configuration.url.nitro).replace("%classname%", String(items[i].classname).split("*")[0]).replace("%revision%", items[i].revision),
                    responseType: "stream"
                }).then(function (response) {
                    response.data.pipe(createWriteStream(path.join(configuration.path.nitro, String(items[i].classname).split("*")[0] + ".nitro")));
                }).catch(
                    function (error) {
                        log(`Download error: ${error}`);
                    }
                );
            }

            if (configuration.download_icon) {
                /// Icon
                console.log(`Downloading icon ${String(configuration.url.icon).replace("%classname%", String(items[i].classname).replace("*", "_")).replace("%revision%", items[i].revision)} => ${path.join(configuration.path.icon, String(items[i].classname).replace("*", "_") + "_icon.png")}`)
                log(`Downloading ${String(items[i].classname).replace("*", "_")}_icon.png`);
                await axios({
                    method: "get",
                    url: String(configuration.url.icon).replace("%classname%", String(items[i].classname).replace("*", "_")).replace("%revision%", items[i].revision),
                    responseType: "stream"
                }).then(function (response) {
                    response.data.pipe(createWriteStream(path.join(configuration.path.icon, String(items[i].classname).replace("*", "_") + "_icon.png")));
                }).catch(
                    function (error) {
                        log(`Download error: ${error}`);
                    }
                );
            }

        }
    }

    /// Catalog page
    if (location == "new") {
        pageId = await new Promise(resolve => {
            mysqlConnection.query(String(configuration.sql.catalog_pages), { caption: pagename, parentid: selectedpage }, function (error, results) {
                if (error) {
                    win.send("error", "MySQL Error!", error);
                    log(`Creating page error => ${error}`);
                    throw error;
                }
                resolve(results.insertId);
            });
        });
        log(`Created catalog_page with name "${pagename}" and id ${pageId}.`);
    } else {
        pageId = parseInt(selectedpage);
    }

    if (pageId == 0) {
        win.send("error", "Error!", "Error in catalog_page.");
        return;
    }

    /// Insert
    for (l = 0; l < 2; l++) {

        if (l == 0) {
            items = cart.room;
            item_type = "s";
        } else {
            items = cart.wall;
            item_type = "i";
        }

        for (i = 0; i < items.length; i++) {

            if (!items[i].revision)
                items[i].revision = 0;

            e.reply("setImportingAction", "Add furni to database.", items[i].classname, `${i + 1} for ${items.length}`, items[i].classname, items[i].revision);

            log(`Inserting "${items[i].classname}" in items_base.`);

            /// items_base
            baseItemId = await new Promise(resolve => {

                if (!items[i].x)
                    items[i].x = 1;
                if (!items[i].y)
                    items[i].y = 1;
                if (!items[i].allowstack)
                    items[i].allowstack = 1;
                if (!items[i].allowsit)
                    items[i].allowsit = 0;
                if (!items[i].allowlay)
                    items[i].allowlay = 0;

                mysqlConnection.query(String(configuration.sql.items_base), { name: items[i].name, classname: items[i].classname, type: item_type, x: items[i].x, y: items[i].y, allow_stack: items[i].allowstack, allow_sit: 0, allow_sit: items[i].allowsit, allow_lay: items[i].allowlay }, function (error, results) {
                    if (error) {
                        win.send("error", `Error insert "${items[i].classname}" to items_base.`, error);
                        log(`Error insert "${items[i].classname}" to items_base. => ${error}`);
                        throw error;
                    }
                    resolve(results.insertId)
                });

            });

            if (baseItemId > 0) {

                /// update sprite_id
                log(`Updating "${items[i].classname}" sprite_id.`);
                mysqlConnection.query(String(configuration.sql.sprite_id), { id: baseItemId }, function (error) {
                    if (error) {
                        win.send("error", `Erro update "${items[i].classname}" sprite_id.`, error);
                        log(`Erro update "${items[i].classname}" sprite_id => ${error}`);
                        throw error;
                    }
                });

                /// catalog_items
                log(`Inserting "${items[i].classname}" in catalog_items.`);
                mysqlConnection.query(String(configuration.sql.catalog_items), { itemid: baseItemId, pageid: pageId, name: items[i].classname }, function (error) {
                    if (error) {
                        win.send("error", `Erro inserting "${items[i].classname}" in catalog_items.`, error);
                        log(`Erro inserting "${items[i].classname}" in catalog_items. => ${error}`);
                        throw error;
                    }
                });

                /// push to furnidata.json
                if (String(configuration.path.furnidata_json).length > 0) {
                    log(`Inserting "${items[i].classname}" in furnidata.json`);
                    e.reply("setImportingAction", "Add furni to furnidata.json", items[i].classname, `${i + 1} for ${items.length}`, items[i].classname, items[i].revision);
                    pushtoitem = { id: baseItemId, classname: items[i].classname, revision: items[i].revision, category: "", defaultdir: 0, xdim: items[i].x, ydim: items[i].y, partcolors: items[i].partcolors, name: items[i].name, description: items[i].description, adurl: "", offerid: baseItemId, buyout: true, rentofferid: -1, rentbuyout: false, bc: true, excludeddynamic: false, customparams: "", specialtype: 1, canstandon: false, cansiton: false, canlayon: false, furniline: "phb", environment: "", rare: false };
                    if (item_type == "i") {
                        furnitureData.wallitemtypes.furnitype.push(pushtoitem);
                    } else {
                        furnitureData.roomitemtypes.furnitype.push(pushtoitem);
                    }
                }

                /// push to furnidata.xml
                if (String(configuration.path.furnidata_xml).length > 0) {
                    log(`Inserting "${items[i].classname}" in furnidata.xml`);
                    xml = `<furnitype id="${baseItemId}" classname="${items[i].classname}"><name>${items[i].name}</name><description>${items[i].description}</description><partcolors>`;
                    if (item_type == "s") {
                        try {
                            for (var c = 0; c < items[i].partcolors.color.length; c++) {
                                xml += `<color>${Fitems[i].partcolors.color[c]}</color>`;
                            }
                        } catch { }
                    }
                    xml += `</partcolors><adurl></adurl><offerid>-1</offerid><rentofferid></rentofferid><rentbuyout></rentbuyout></furnitype>\n`;
                    if (item_type == "i") {
                        $furnidata('wallitemtypes').append(xml);
                    } else {
                        $furnidata('roomitemtypes').append(xml);
                    }
                }

            } else {
                log(`Error inserting "${items[i].classname}".`);
                win.send("error", "MySQL Error!", `Error inserting "${items[i].classname}".`);
            }
        }
    }

    /// save furnidata.xml
    if (String(configuration.path.furnidata_xml).length > 0) {
        log(`Saving furnidata.xml`);
        writeFile(String(configuration.path.furnidata_xml), $furnidata.xml(), (err) => {
            if (err) {
                win.send("error", `Erro saving furnidata.xml`, err);
                log(`Error saving furnidata.xml => ${err}`);
            }
        });
    }

    /// save furnidata.json
    if (String(configuration.path.furnidata_json).length > 0) {
        log(`Saving furnidata.json`);
        writeFile(configuration.path.furnidata_json, JSON.stringify(furnitureData), (err) => {
            if (err) {
                win.send("error", `Erro saving furnidata.json`, err);
                log(`Error saving furnidata.json => ${err}`);
            }
        });
    }

    /// finish
    e.reply("setImportingFinish");

})
