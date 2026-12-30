local URL = "http://IP_DO_BOT:3055/"
local SEGREDO = "o_mesmo_API_SECRET_do_env"

local function enviar(dados)
    fetchRemote(URL, {
        method = "POST",
        headers = { ["x-secret"] = SEGREDO, ["Content-Type"] = "application/json" },
        postData = toJSON(dados, true),
        connectionAttempts = 3,
    }, function(_, info)
        if not info.success then
            outputDebugString("[f1bot] falhou: " .. tostring(info.statusCode), 2)
        end
    end)
end

function claCriado(id, nome)
    enviar({ acao = "criar", id = tostring(id), nome = nome })
end

function claApagado(id)
    enviar({ acao = "apagar", id = tostring(id) })
end
